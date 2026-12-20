import "dotenv/config";
import express from "express";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { GoogleGenAI } from "@google/genai";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === "production";
const HOST = process.env.HOST || (IS_PRODUCTION ? "0.0.0.0" : "127.0.0.1");
const TRUSTED_PROXY_CIDRS = (process.env.TRUSTED_PROXY_CIDRS ?? "")
  .split(",")
  .map((range) => range.trim())
  .filter(Boolean);

// Lazily initialize v1beta client for Gemini 3.8 TTS models only when configured and needed.
let audioAiClient: GoogleGenAI | null = null;
function getAudioAi(): GoogleGenAI {
  if (!audioAiClient) {
    audioAiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return audioAiClient;
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 20;
const ipRequestLog = new Map<string, number[]>();

function isIpRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (ipRequestLog.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (recent.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipRequestLog.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipRequestLog.set(ip, recent);
  if (ipRequestLog.size > 500) {
    const oldestKey = ipRequestLog.keys().next().value;
    if (oldestKey !== undefined) ipRequestLog.delete(oldestKey);
  }
  return false;
}

const ASSET_PATH_PREFIXES = ["/assets/", "/src/", "/voiceover/"];
function isLikelyStaticAssetRequest(reqPath: string): boolean {
  if (ASSET_PATH_PREFIXES.some((prefix) => reqPath.startsWith(prefix))) return true;
  return /\.[a-z0-9]{1,8}$/i.test(reqPath);
}

const ALLOWED_VOICES = new Set(["Puck", "Fenrir", "Kore", "Charon", "Zephyr"]);
const MAX_TEXT_LENGTH = 1200;
const MAX_CACHE_ENTRIES = 80;
const MAX_DISK_CACHE_ENTRIES = 80;
const TTS_DISK_CACHE_DIR = path.join(os.tmpdir(), "adham-lab11-tts-cache");
const ttsCache = new Map<string, Buffer>();
const inFlightTts = new Map<string, Promise<Buffer>>();

let ttsCooldownUntil = 0;
let ttsCooldownMessage = "";

const EGYPTIAN_NARRATION_STYLE =
  "Speak naturally in warm, expressive Egyptian colloquial Arabic (اللهجة العامية المصرية القاهرية), like a friendly Egyptian storyteller reading an exciting adventure story for an 11-year-old boy. Pronounce ج as a hard Egyptian 'g' and ق as a gentle glottal stop when natural in everyday Egyptian words, without stiff classical endings. Keep a lively, warm, affectionate pace with clear enunciation.";

function getDiskCachePath(key: string): string {
  const hash = crypto.createHash("sha256").update(key).digest("hex");
  return path.join(TTS_DISK_CACHE_DIR, `${hash}.wav`);
}

function pruneDiskCache(): void {
  try {
    const entries = fs.readdirSync(TTS_DISK_CACHE_DIR, { withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name.endsWith(".wav"))
      .map((entry) => {
        const filePath = path.join(TTS_DISK_CACHE_DIR, entry.name);
        return { filePath, modifiedAt: fs.statSync(filePath).mtimeMs };
      })
      .sort((a, b) => a.modifiedAt - b.modifiedAt);

    while (entries.length > MAX_DISK_CACHE_ENTRIES) {
      const oldest = entries.shift();
      if (oldest) fs.unlinkSync(oldest.filePath);
    }
  } catch {
    /* Disk cache is best-effort. */
  }
}

function getCachedAudio(key: string): Buffer | null {
  const hit = ttsCache.get(key);
  if (hit) {
    // Refresh insertion order for simple LRU eviction.
    ttsCache.delete(key);
    ttsCache.set(key, hit);
    return hit;
  }

  try {
    const filePath = getDiskCachePath(key);
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (buf.length > 0) {
        setCachedAudio(key, buf, false);
        return buf;
      }
    }
  } catch {
    /* Disk cache is best-effort. */
  }
  return null;
}

function setCachedAudio(key: string, audio: Buffer, persist = true): void {
  if (ttsCache.has(key)) ttsCache.delete(key);
  ttsCache.set(key, audio);
  while (ttsCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey === undefined) break;
    ttsCache.delete(oldestKey);
  }

  if (persist) {
    try {
      fs.mkdirSync(TTS_DISK_CACHE_DIR, { recursive: true });
      fs.writeFileSync(getDiskCachePath(key), audio);
      pruneDiskCache();
    } catch {
      /* Disk cache is best-effort. */
    }
  }
}

function isRateLimitError(error: unknown, message: string): boolean {
  const errObj = error as { status?: unknown; code?: unknown } | null;
  if (errObj?.status === 429 || errObj?.code === 429 || errObj?.code === "RESOURCE_EXHAUSTED") {
    return true;
  }
  return /\b429\b|rate limit|resource_exhausted|quota/i.test(message);
}

function parseRetryAfterMs(message: string): number {
  const match = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d+)?)s)?/i);
  if (match && (match[1] || match[2] || match[3])) {
    const hours = Number(match[1] ?? 0);
    const minutes = Number(match[2] ?? 0);
    const seconds = Number(match[3] ?? 0);
    const totalMs = Math.ceil((hours * 3600 + minutes * 60 + seconds) * 1000);
    if (totalMs > 0) return Math.min(totalMs, 24 * 60 * 60 * 1000);
  }
  return 60 * 60 * 1000;
}

class RateLimitCooldownError extends Error {
  readonly retryAfterSeconds: number;
  constructor(message: string, retryAfterSeconds: number) {
    super(message);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

async function generateEgyptianSpeech(text: string, voice: string): Promise<Buffer> {
  const cacheKey = `${voice}:${text}`;
  const cached = getCachedAudio(cacheKey);
  if (cached) return cached;

  const now = Date.now();
  if (now < ttsCooldownUntil) {
    const retryAfterSeconds = Math.max(1, Math.ceil((ttsCooldownUntil - now) / 1000));
    throw new RateLimitCooldownError(
      ttsCooldownMessage || "TTS quota temporarily reached; falling back to device speech.",
      retryAfterSeconds,
    );
  }

  const existing = inFlightTts.get(cacheKey);
  if (existing) return existing;

  const task = (async () => {
    const interaction = await getAudioAi().interactions.create({
      model: "gemini-3.8-flash-lite-tts",
      input: [
        {
          type: "text",
          text,
          annotations: [
            {
              type: "speech_metadata",
              style: EGYPTIAN_NARRATION_STYLE,
            },
          ],
        },
      ],
      response_format: { type: "audio" },
      generation_config: {
        speech_config: [
          {
            language: "ar-EG",
            voice,
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      throw new Error("TTS response did not include audio data.");
    }

    const wavBuffer = Buffer.from(audio.data, "base64");
    setCachedAudio(cacheKey, wavBuffer);
    return wavBuffer;
  })();

  inFlightTts.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inFlightTts.delete(cacheKey);
  }
}

type SpeechGenerator = (text: string, voice: string) => Promise<Buffer>;

export function createApiApp(synthesize: SpeechGenerator = generateEgyptianSpeech) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", TRUSTED_PROXY_CIDRS.length ? TRUSTED_PROXY_CIDRS : false);

  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  app.use(express.json({ limit: "32kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      ttsConfigured: Boolean(process.env.GEMINI_API_KEY),
      cooldownActive: Date.now() < ttsCooldownUntil,
    });
  });

  app.post("/api/tts", async (req, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({ error: "Voice synthesis service is not configured." });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || "unknown";
    if (isIpRateLimited(clientIp)) {
      res.setHeader("Retry-After", "60");
      res.status(429).json({
        error: "Too many voice requests; please wait a minute.",
        code: "CLIENT_RATE_LIMITED",
        retryAfterSeconds: 60,
      });
      return;
    }

    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!rawText) {
      res.status(400).json({ error: "Text is required." });
      return;
    }
    if (rawText.length > MAX_TEXT_LENGTH) {
      res.status(400).json({ error: "Text exceeds maximum allowed length." });
      return;
    }

    const requestedVoice = typeof req.body?.voice === "string" ? req.body.voice.trim() : "Puck";
    const voice = ALLOWED_VOICES.has(requestedVoice) ? requestedVoice : "Puck";

    try {
      const wavBuffer = await synthesize(rawText, voice);
      res.setHeader("Content-Type", "audio/wav");
      res.setHeader("Content-Length", String(wavBuffer.length));
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.status(200).send(wavBuffer);
    } catch (error) {
      if (error instanceof RateLimitCooldownError) {
        res.setHeader("Retry-After", String(error.retryAfterSeconds));
        res.status(429).json({
          error: error.message,
          code: "RATE_LIMITED",
          retryAfterSeconds: error.retryAfterSeconds,
        });
        return;
      }

      const message = error instanceof Error ? error.message : "Failed to synthesize speech.";
      if (isRateLimitError(error, message)) {
        const retryMs = parseRetryAfterMs(message);
        const retryAfterSeconds = Math.max(1, Math.ceil(retryMs / 1000));
        ttsCooldownUntil = Date.now() + retryMs;
        ttsCooldownMessage = message;
        console.warn(`TTS rate limit reached; pausing upstream TTS calls for ${retryAfterSeconds}s.`);
        res.setHeader("Retry-After", String(retryAfterSeconds));
        res.status(429).json({
          error: message,
          code: "RATE_LIMITED",
          retryAfterSeconds,
        });
        return;
      }

      console.error("TTS synthesis error:", message);
      res.status(502).json({ error: message });
    }
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.use((req, res, next) => {
      if (req.path.startsWith("/api/")) {
        next();
        return;
      }
      if (isLikelyStaticAssetRequest(req.path)) {
        res.status(404).type("text/plain").send("Not found.");
        return;
      }
      const indexHtml = path.join(distDir, "index.html");
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
        return;
      }
      res.status(404).send("Build not found.");
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`ADHAM LAB 11 server running on http://${HOST}:${PORT}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void startServer();
}
