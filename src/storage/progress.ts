import { openDB } from "idb";

export type GameProgress = { bestShards: number; completed: boolean };
export type AdventureScreen = "story" | "playing" | "mini-game" | "circuit-game" | "wind-intro" | "wind-game" | "bridge-intro" | "bridge-game" | "memory-game" | "ending";
export type AdventureCheckpoint = {
  screen: AdventureScreen;
  nodeId: string;
  strengthBadge: string | null;
  windRoute: "watch" | "gust";
  bridgeApproach: "wide-base" | "side-brace";
  savedAt?: number;
};

const CHECKPOINT_SCREENS: readonly string[] = ["story", "playing", "mini-game", "circuit-game", "wind-intro", "wind-game", "bridge-intro", "bridge-game", "memory-game"];
let checkpointWrites: Promise<void> = Promise.resolve();
export type ProgressLoadResult =
  | { status: "ok"; progress: GameProgress }
  | { status: "error" };

const EMPTY_PROGRESS: GameProgress = { bestShards: 0, completed: false };
const DB_NAME = "adham-lab-11";
const STORE = "progress";
let databasePromise: ReturnType<typeof openDB> | null = null;
const CHECKPOINT_EVENT = "adham-checkpoint-change";
const CHECKPOINT_CHANNEL = "adham-checkpoint-sync-v1";

function announceCheckpointChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(CHECKPOINT_EVENT));
  if (typeof BroadcastChannel !== "undefined") {
    try { const channel = new BroadcastChannel(CHECKPOINT_CHANNEL); channel.postMessage("changed"); channel.close(); } catch { /* Cross-tab sync is optional. */ }
  }
}

function database() {
  if (!databasePromise) databasePromise = openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    },
    blocking() {
      const opened = databasePromise;
      databasePromise = null;
      void opened?.then(db => db.close());
    },
    terminated() { databasePromise = null; },
  }).catch(error => { databasePromise = null; throw error; });
  return databasePromise;
}

function validNodeId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z0-9-]{1,80}$/i.test(value);
}

function validSavedAt(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= Date.now() + 60_000;
}

function isAdventureCheckpoint(value: unknown): value is AdventureCheckpoint {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const checkpoint = value as Record<string, unknown>;
  return typeof checkpoint.screen === "string" && CHECKPOINT_SCREENS.includes(checkpoint.screen)
    && validNodeId(checkpoint.nodeId)
    && (checkpoint.strengthBadge === null || checkpoint.strengthBadge === "فضول الباحث" || checkpoint.strengthBadge === "إصرار المجرّب")
    && (checkpoint.windRoute === "watch" || checkpoint.windRoute === "gust")
    && (checkpoint.bridgeApproach === "wide-base" || checkpoint.bridgeApproach === "side-brace")
    && (checkpoint.savedAt === undefined || validSavedAt(checkpoint.savedAt));
}

export async function loadCheckpoint(): Promise<AdventureCheckpoint | null> {
  try {
    const db = await database();
    const value: unknown = await db.get(STORE, "checkpoint");
    if (!isAdventureCheckpoint(value)) return null;
    return { ...value, savedAt: value.savedAt };
  } catch {
    return null;
  }
}

export function saveCheckpoint(checkpoint: AdventureCheckpoint): Promise<void> {
  if (!isAdventureCheckpoint(checkpoint)) return Promise.reject(new TypeError("Invalid adventure checkpoint."));
  const safeCheckpoint: AdventureCheckpoint = { ...checkpoint, savedAt: Date.now() };
  const write = checkpointWrites.catch(() => undefined).then(async () => {
    const db = await database();
    await db.put(STORE, safeCheckpoint, "checkpoint");
    announceCheckpointChange();
  });
  checkpointWrites = write;
  return write;
}

export function clearCheckpoint(): Promise<void> {
  const write = checkpointWrites.catch(() => undefined).then(async () => {
    const db = await database();
    await db.delete(STORE, "checkpoint");
    announceCheckpointChange();
  });
  checkpointWrites = write;
  return write;
}

export function subscribeCheckpoint(listener: (checkpoint: AdventureCheckpoint | null) => void) {
  if (typeof window === "undefined") return () => undefined;
  const refresh = () => { void loadCheckpoint().then(listener); };
  window.addEventListener(CHECKPOINT_EVENT, refresh);
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try { channel = new BroadcastChannel(CHECKPOINT_CHANNEL); channel.addEventListener("message", refresh); } catch { channel = null; }
  }
  return () => {
    window.removeEventListener(CHECKPOINT_EVENT, refresh);
    channel?.removeEventListener("message", refresh);
    channel?.close();
  };
}

export async function loadProgress(): Promise<ProgressLoadResult> {
  try {
    const db = await database();
    const stored = await db.get(STORE, "main");
    if (stored === undefined) {
      return { status: "ok", progress: EMPTY_PROGRESS };
    }
    if (!isValidProgress(stored)) {
      return { status: "error" };
    }
    return { status: "ok", progress: stored };
  } catch {
    // A failed read is not an empty save. Never write defaults over unknown data.
    return { status: "error" };
  }
}

function isValidProgress(value: unknown): value is GameProgress {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const progress = value as Record<string, unknown>;
  return typeof progress.bestShards === "number"
    && Number.isInteger(progress.bestShards)
    && progress.bestShards >= 0
    && progress.bestShards <= 10
    && typeof progress.completed === "boolean";
}

export async function saveProgress(progress: GameProgress): Promise<void> {
  if (!isValidProgress(progress)) throw new TypeError("Invalid game progress.");
  const db = await database();
  const transaction = db.transaction(STORE, "readwrite");
  const stored: unknown = await transaction.store.get("main");
  if (stored !== undefined && !isValidProgress(stored)) {
    transaction.abort();
    throw new TypeError("Stored progress is invalid; refusing to overwrite it.");
  }
  const existing = isValidProgress(stored) ? stored : EMPTY_PROGRESS;
  const merged: GameProgress = {
    bestShards: Math.max(existing?.bestShards ?? 0, progress.bestShards),
    completed: Boolean(existing?.completed || progress.completed),
  };
  await transaction.store.put(merged, "main");
  await transaction.done;
}
