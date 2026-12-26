import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "./store/player";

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

const song = (more: Partial<Track>): Track => ({ id: "dQw4w9WgXcQ", title: "Mix", artist: "Band", audioUrl: "/api/stream/dQw4w9WgXcQ", coverUrl: "", source: "youtube", ...more });

describe("chapters", () => {
  it("are asked for long videos and episodes only, for the audio being heard", async () => {
    const { chaptersAddress } = await import("./chapters");
    expect(chaptersAddress(song({ duration: 200 }), 0)).toBe(null);
    expect(chaptersAddress(song({ duration: 900 }), 0)).toBe("/api/chapters/dQw4w9WgXcQ");
    // The player may know a length the track did not.
    expect(chaptersAddress(song({}), 600)).toBe("/api/chapters/dQw4w9WgXcQ");
    expect(chaptersAddress(song({ duration: 900, audioUrl: "/api/stream/aaaaaaaaaaa?as=dQw4w9WgXcQ" }), 0)).toBe("/api/chapters/aaaaaaaaaaa");
    expect(chaptersAddress(song({ id: "pod-9-x", source: "podcast", audioUrl: "/api/discover/podcast/play?id=9&guid=g%201&as=pod-9-x" }), 0)).toBe("/api/discover/podcast/chapters?id=9&guid=g%201");
    expect(chaptersAddress(song({ source: "local", duration: 900 }), 0)).toBe(null);
    expect(chaptersAddress(song({ source: "radio", duration: 900 }), 0)).toBe(null);
  });

  it("know which one is playing", async () => {
    const { chapterAt } = await import("./chapters");
    const list = [{ time: 10, title: "a" }, { time: 100, title: "b" }];
    expect(chapterAt(list, 5)).toBe(-1);
    expect(chapterAt(list, 10)).toBe(0);
    expect(chapterAt(list, 99.9)).toBe(1);
    expect(chapterAt(list, 500)).toBe(1);
  });

  it("are asked for once, and kept for when there is no signal", async () => {
    const ask = vi.fn(async () => new Response(JSON.stringify({ chapters: [{ time: 0, title: "One" }, { time: 60, title: "Two" }, { time: "x", title: "bad" }] })));
    vi.stubGlobal("fetch", ask);
    const first = await import("./chapters");
    await Promise.all([first.loadChapters("/api/chapters/a"), first.loadChapters("/api/chapters/a")]);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(first.useChapterStore.getState().by["/api/chapters/a"].map((c) => c.title)).toEqual(["One", "Two"]);
    // Opened again with no signal.
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("off"))));
    const later = await import("./chapters");
    await later.loadChapters("/api/chapters/a", true);
    expect(later.useChapterStore.getState().by["/api/chapters/a"]).toHaveLength(2);
  });
});

describe("sleeping at the end of a chapter", () => {
  it("aims at the next chapter, moves with a jump, and ends with the song after the last", async () => {
    const { usePlayerStore } = await import("./store/player");
    const state = usePlayerStore.getState;
    usePlayerStore.setState({ progress: 70 });
    state().sleepAfterChapter("x", [0, 60, 120]);
    expect(state().sleepChapter).toEqual({ id: "x", starts: [0, 60, 120], at: 120 });
    state().moveSleepChapter(10);
    expect(state().sleepChapter?.at).toBe(60);
    state().moveSleepChapter(130);
    expect([state().sleepChapter, state().sleepAtTrackEnd]).toEqual([null, true]);
    state().startSleepTimer(15);
    expect([state().sleepChapter, state().sleepAtTrackEnd]).toEqual([null, false]);
  });
});
