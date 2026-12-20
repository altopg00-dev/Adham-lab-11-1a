import { describe, expect, it, vi } from "vitest";
import { startPortalChallenge } from "./PortalScreen";

describe("startPortalChallenge", () => {
  it("stops narration, clears the bookmark, then enters the challenge", () => {
    const calls: string[] = [];

    startPortalChallenge(
      () => calls.push("stop"),
      () => calls.push("clear"),
      () => calls.push("enter"),
      false,
    );

    expect(calls).toEqual(["stop", "clear", "enter"]);
  });

  it("preserves the bookmark in preview mode", () => {
    const clearProgress = vi.fn();

    startPortalChallenge(vi.fn(), clearProgress, vi.fn(), true);

    expect(clearProgress).not.toHaveBeenCalled();
  });
});
