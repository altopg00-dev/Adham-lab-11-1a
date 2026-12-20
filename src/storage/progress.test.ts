import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  openDB: vi.fn(),
}));

vi.mock("idb", () => ({
  openDB: mocks.openDB,
}));

import { loadProgress, saveCheckpoint } from "./progress";

describe("loadProgress", () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.openDB.mockReset();
    mocks.openDB.mockResolvedValue({ get: mocks.get });
  });

  it("returns a valid saved progress record", async () => {
    mocks.get.mockResolvedValue({ bestShards: 7, completed: true });

    await expect(loadProgress()).resolves.toEqual({
      status: "ok",
      progress: { bestShards: 7, completed: true },
    });
  });

  describe("saveCheckpoint", () => {
    it("rejects terminal screens that should not be resumable", async () => {
      await expect(saveCheckpoint({
        screen: "ending",
        nodeId: "ending",
        strengthBadge: null,
        windRoute: "watch",
        bridgeApproach: "wide-base",
      })).rejects.toThrow("Invalid adventure checkpoint.");
    });
  });

  it("returns the current defaults when the record is missing", async () => {
    mocks.get.mockResolvedValue(undefined);

    await expect(loadProgress()).resolves.toEqual({
      status: "ok",
      progress: { bestShards: 0, completed: false },
    });
  });

  it.each([
    null,
    [],
    "invalid",
    {},
    { bestShards: "7", completed: true },
    { bestShards: 7, completed: "true" },
    { bestShards: 7.5, completed: true },
  ])("returns an error for invalid value types: %j", async (stored) => {
    mocks.get.mockResolvedValue(stored);

    await expect(loadProgress()).resolves.toEqual({ status: "error" });
  });

  it.each([-1, 11])("returns an error for bestShards outside the allowed range: %s", async (bestShards) => {
    mocks.get.mockResolvedValue({ bestShards, completed: false });

    await expect(loadProgress()).resolves.toEqual({ status: "error" });
  });

  it.each([0, 10])("accepts bestShards at the allowed boundaries: %s", async (bestShards) => {
    mocks.get.mockResolvedValue({ bestShards, completed: false });

    await expect(loadProgress()).resolves.toEqual({
      status: "ok",
      progress: { bestShards, completed: false },
    });
  });
});
