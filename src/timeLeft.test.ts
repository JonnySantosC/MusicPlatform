import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Time left", () => {
  it("is still chosen after the app is opened again", async () => {
    vi.useFakeTimers();
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    vi.stubGlobal("localStorage", storage);
    vi.stubGlobal("window", { localStorage: storage, addEventListener: () => {}, setTimeout, clearTimeout });
    vi.stubGlobal("document", { addEventListener: () => {} });
    const open = async () => {
      vi.resetModules();
      return (await import("./store/player")).usePlayerStore;
    };

    const first = await open();
    expect(first.getState().showTimeLeft).toBe(false);
    first.getState().toggleTimeLeft();
    await vi.advanceTimersByTimeAsync(1000);
    expect((await open()).getState().showTimeLeft).toBe(true);
  });
});
