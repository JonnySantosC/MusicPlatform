import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const stored = new Map<string, string>();
const storage = {
  getItem: (k: string) => stored.get(k) ?? null,
  setItem: (k: string, v: string) => void stored.set(k, v),
  removeItem: (k: string) => void stored.delete(k),
};

beforeEach(() => {
  stored.clear();
  vi.resetModules();
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: () => {},
    removeEventListener: () => {},
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
});
afterEach(() => vi.unstubAllGlobals());

describe("the daily mixes", () => {
  it("counts one artist once however a video spells the name", async () => {
    const { getDailyMixes } = await import("./dailyMixes");
    const mixes = getDailyMixes(
      {
        a: { artist: "Adele", count: 3 },
        b: { artist: "adele - Topic", count: 3 },
        c: { artist: "Muse", count: 4 },
      },
      []
    );
    const labels = mixes.map((m) => m.label).join("|");
    expect(labels).toContain("Adele");
    expect(labels).toContain("Muse");
    expect(labels).not.toMatch(/Topic|adele/);
  });
});

describe("kept audiobooks", () => {
  it("drops a chapter with no file", async () => {
    stored.set(
      "monkey-books-kept",
      JSON.stringify([{ id: "b", title: "Book", chapters: [{ file: "1.mp3", title: "One" }, { title: "Lost" }] }])
    );
    const { keptBooks } = await import("./books");
    expect(keptBooks()[0].chapters.map((c) => c.title)).toEqual(["One"]);
  });
});

describe("a show that answers without episodes", () => {
  it("is left out instead of breaking the drive", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, json: async () => ({ id: "1", title: "Show" }) }));
    const { fetchFeeds } = await import("./dailyDrive");
    expect(await fetchFeeds(["1"])).toEqual([]);
  });
});

describe("the copy of what is saved", () => {
  it("does not carry a reset that is still waiting", async () => {
    const { inCopy } = await import("./deviceCopy");
    expect(inCopy("monkey-reset")).toBe(false);
    expect(inCopy("monkey-profiles")).toBe(true);
  });
});

describe("the DJ on Android", () => {
  it("turns the music back up when the phone says the line is over", async () => {
    const duck = vi.fn();
    vi.doMock("./audio/audioEngine", () => ({ audioEngine: { duck } }));
    vi.doMock("./flow", () => ({ playFlow: async () => true }));
    const lines: string[] = [];
    Object.assign(window, { MonkeyAndroid: { speak: (t: string) => lines.push(t), stopSpeaking: () => {} } });
    const { startDj, stopDj } = await import("./dj");
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({
      tracks: [{ id: "x", title: "Song", artist: "Band", duration: 100, coverUrl: "", audioUrl: "/a", source: "youtube" }],
      currentIndex: 0,
      isPlaying: true,
    });
    await startDj();
    expect(lines).toHaveLength(1);
    expect(duck).toHaveBeenLastCalledWith(true);
    window.monkeySpoke!();
    expect(duck).toHaveBeenLastCalledWith(false);
    stopDj();
  });
});
