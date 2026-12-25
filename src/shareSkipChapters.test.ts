import { afterEach, describe, expect, it, vi } from "vitest";
import { listMessage, readList, LIST_PREFIX, MAX_SHARED } from "./shareList";
import { jumpFrom, loadSegments, type Segments } from "./segments";
import { chapterTrack } from "./books";
import { pickNextIndex, type Track } from "./store/player";
import { sanitizePersisted } from "./store/sanitize";

// Put back even when a check fails, so one failure does not bring down the rest.
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const song = (n: number, extra: Partial<Track> = {}): Track => ({
  id: `video${String(n).padStart(6, "0")}`,
  title: `Canción ${n}`,
  artist: "Árbol",
  coverUrl: "",
  audioUrl: `/api/stream/video${String(n).padStart(6, "0")}`,
  duration: 200,
  source: "youtube",
  ...extra,
});

describe("sharing a playlist", () => {
  it("survives the trip through a message, even joined onto one line", () => {
    const made = listMessage("Viaje ☀", [song(1), song(2), song(3, { source: "local" })])!;
    expect(made).toMatchObject({ count: 2, left: 1 });
    const back = readList(made.message.replace(/\n/g, ""))!;
    expect(back.name).toBe("Viaje ☀");
    expect(back.tracks.map((t) => [t.id, t.title, t.artist, t.duration])).toEqual([
      ["video000001", "Canción 1", "Árbol", 200],
      ["video000002", "Canción 2", "Árbol", 200],
    ]);
    expect(back.tracks[0].audioUrl).toBe("/api/stream/video000001");
  });

  it("keeps long lists to a size a message can carry", () => {
    const many = Array.from({ length: 400 }, (_, i) =>
      song(i, { title: "ñ".repeat(150), artist: "ü".repeat(90) })
    );
    const made = listMessage("x".repeat(200), many)!;
    expect(made).toMatchObject({ count: MAX_SHARED, left: 100 });
    expect(made.message.length).toBeLessThan(200_000);
    expect(readList(made.message)!.tracks).toHaveLength(MAX_SHARED);
  });

  it("refuses nonsense and anything that is not a YouTube id", () => {
    expect(readList("hello")).toBeNull();
    expect(readList(`${LIST_PREFIX}@@@`)).toBeNull();
    expect(readList(`${LIST_PREFIX}abc`)).toBeNull();
    const bad = btoa(JSON.stringify({ v: 1, n: "x", s: [["../../etc", "t", "a", 1], ["video000001", "", "a", 1]] }));
    expect(readList(LIST_PREFIX + bad.replace(/=+$/, ""))).toBeNull();
    expect(listMessage("none", [song(1, { source: "podcast" })])).toBeNull();
  });
});

describe("skipping the talking", () => {
  const marked: Segments = { duration: 213, parts: [[0, 12.5], [100, 130], [200, 212]] };

  it("jumps out of a part just after it begins", () => {
    expect(jumpFrom(marked, 0.3, 213)).toBe(12.5);
    expect(jumpFrom(marked, 8, 213)).toBe(12.5);
    expect(jumpFrom(marked, 100.2, 213)).toBe(130);
    // Running to the end of the video ends the song.
    expect(jumpFrom(marked, 200.1, 213)).toBe(213);
  });

  it("leaves music, and a listener who seeks into a part, alone", () => {
    expect(jumpFrom(marked, 50, 213)).toBeNull();
    expect(jumpFrom(marked, 115, 213)).toBeNull();
    expect(jumpFrom(marked, 12.6, 213)).toBeNull();
    expect(jumpFrom(undefined, 0, 213)).toBeNull();
  });

  it("does not keep asking a service that is not answering", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn(() => Promise.reject(new Error("down")));
    vi.stubGlobal("fetch", fetch);
    for (let i = 0; i < 5; i++) {
      loadSegments("video000009");
      await vi.advanceTimersByTimeAsync(250);
    }
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    loadSegments("video000009");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("ignores marks made on a different upload", () => {
    expect(jumpFrom(marked, 0.3, 260)).toBeNull();
  });
});

describe("audiobook chapters", () => {
  const book = { id: "tale_1", title: "A Tale", author: "Someone", artwork: "https://archive.org/services/img/tale_1" };
  const chapters = [1, 2, 3].map((n) =>
    chapterTrack(book, { file: `a_long_shared_beginning_of_the_name_${n}.mp3`, title: `Chapter ${n}`, duration: 60 })
  );

  it("get ids of their own and are kept when the app is reopened", () => {
    expect(new Set(chapters.map((c) => c.id)).size).toBe(3);
    const saved = sanitizePersisted({ tracks: chapters });
    expect(saved.tracks?.map((t) => t.audioUrl)).toEqual(chapters.map((c) => c.audioUrl));
  });

  it("play in order even with shuffle on", () => {
    const state = {
      tracks: chapters, currentIndex: 0, shuffle: true, smartShuffle: false, repeat: "off" as const,
      blockedSongs: {}, blockedArtists: {}, playHistory: [], offlineTracks: {}, favorites: [], playCounts: {},
    };
    expect(pickNextIndex(state as never)).toBe(1);
  });
});
