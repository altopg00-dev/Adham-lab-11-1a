import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiApp } from "./server";

async function postJson(app: ReturnType<typeof createApiApp>, payload: unknown) {
  const server = app.listen(0, "127.0.0.1") as Server;
  await once(server, "listening");
  const address = server.address() as AddressInfo;

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = Buffer.from(await response.arrayBuffer());
    return { response, body };
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("POST /api/tts", () => {
  it("reports missing API configuration without calling synthesis", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const synthesize = vi.fn(async () => Buffer.from("audio"));

    const { response } = await postJson(createApiApp(synthesize), { text: "hello" });

    expect(response.status).toBe(503);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("rejects empty and over-limit text before calling synthesis", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const synthesize = vi.fn(async () => Buffer.from("audio"));
    const app = createApiApp(synthesize);

    const empty = await postJson(app, { text: " " });
    const tooLong = await postJson(app, { text: "x".repeat(1201) });

    expect(empty.response.status).toBe(400);
    expect(tooLong.response.status).toBe(400);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it("returns synthesized audio with the expected content type", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const synthesize = vi.fn(async () => Buffer.from([1, 2, 3]));

    const { response, body } = await postJson(createApiApp(synthesize), { text: "مرحبا", voice: "Kore" });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("audio/wav");
    expect(body).toEqual(Buffer.from([1, 2, 3]));
    expect(synthesize).toHaveBeenCalledWith("مرحبا", "Kore");
  });

  it("honors upstream retry-after messages and enters cooldown", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test-key");
    const quotaError = Object.assign(new Error("Please retry in 2m"), { status: 429 });
    const synthesize = vi.fn(async () => { throw quotaError; });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const { response } = await postJson(createApiApp(synthesize), { text: "مرحبا" });

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("120");
    expect(synthesize).toHaveBeenCalledOnce();
  });
});
