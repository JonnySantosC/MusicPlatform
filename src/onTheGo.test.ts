import { afterEach, describe, expect, it, vi } from "vitest";
import { lighter } from "./dataSaver";
import { mostPlayed } from "./smartDownloads";
import { pickNextIndex, usePlayerStore, type Track } from "./store/player";
import { sanitizePersisted } from "./store/sanitize";

const song = (id: string): Track => ({
  id, title: id, artist: "Artist", duration: 200, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube",
});

describe("data saver", () => {
  it("asks for the small version only when it should", () => {
    expect(lighter("/api/stream/abc", "off", true)).toBe("/api/stream/abc");
    expect(lighter("/api/stream/abc", "mobile", false)).toBe("/api/stream/abc");
    expect(lighter("/api/stream/abc", "mobile", true)).toBe("/api/stream/abc?quality=low");
    expect(lighter("/api/stream/abc", "always", false)).toBe("/api/stream/abc?quality=low");
  });

  it("leaves other addresses alone", () => {
    for (const url of ["/api/local/stream?path=a.mp3", "https://radio.example/live", "blob:x", "/api/stream/a?quality=low"]) {
      expect(lighter(url, "always", true)).toBe(url);
    }
  });
});

describe("smart downloads", () => {
  it("takes the most played, twice or more, leaving out the skipped", () => {
    const known = new Map(["a", "b", "c", "d"].map((id) => [id, song(id)]));
    const plays = { a: { count: 2 }, b: { count: 9 }, c: { count: 1 }, d: { count: 5 }, gone: { count: 20 } };
    expect(mostPlayed(plays, known).map((t) => t.id)).toEqual(["b", "d", "a"]);
    expect(mostPlayed(plays, known, (t) => t.id === "b", 1).map((t) => t.id)).toEqual(["d"]);
  });

  it("remembers a download you deleted until you save it again", () => {
    usePlayerStore.getState().markDownloaded(song("x"));
    usePlayerStore.getState().unmarkDownloaded("x");
    expect(usePlayerStore.getState().notKept).toContain("x");
    usePlayerStore.getState().markDownloaded(song("x"));
    expect(usePlayerStore.getState().notKept).not.toContain("x");
  });

  it("keeps the new settings through a save, and drops nonsense", () => {
    expect(sanitizePersisted({ dataSaver: "mobile", smartDownloads: true, notKept: ["a", 3] })).toMatchObject({
      dataSaver: "mobile", smartDownloads: true, notKept: ["a"],
    });
    expect(sanitizePersisted({ dataSaver: "turbo" }).dataSaver).toBeUndefined();
  });
});

describe("with no signal", () => {
  afterEach(() => vi.unstubAllGlobals());
  const state = {
    tracks: ["a", "b", "c", "d"].map(song), currentIndex: 0, shuffle: false, smartShuffle: false,
    repeat: "all" as const, favorites: [], playCounts: {}, offlineTracks: { d: song("d") },
  };

  it("goes to what is on the device", () => {
    vi.stubGlobal("navigator", { onLine: false });
    expect(pickNextIndex(state)).toBe(3);
    expect(pickNextIndex({ ...state, shuffle: true })).toBe(3);
  });

  it("plays as usual with a signal, or with nothing saved", () => {
    vi.stubGlobal("navigator", { onLine: true });
    expect(pickNextIndex(state)).toBe(1);
    vi.stubGlobal("navigator", { onLine: false });
    expect(pickNextIndex({ ...state, offlineTracks: {} })).toBe(1);
  });
});
