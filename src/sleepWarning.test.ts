import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.resetModules();
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, addEventListener: () => {}, removeEventListener: () => {}, setTimeout, clearTimeout });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
});
afterEach(() => vi.unstubAllGlobals());

describe("more time on the sleep timer", () => {
  it("is added to a running timer, and not to none", async () => {
    const { usePlayerStore } = await import("./store/player");
    const state = usePlayerStore.getState;
    state().extendSleepTimer(15);
    expect(state().sleepEndsAt).toBe(null);
    state().startSleepTimer(1);
    const before = state().sleepEndsAt!;
    state().extendSleepTimer(15);
    expect(state().sleepEndsAt).toBe(before + 15 * 60000);
  });
});
