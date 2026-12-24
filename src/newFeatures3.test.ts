import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore, type Track } from "./store/player";
import { MAX_BOOKMARKS, sanitizePersisted } from "./store/sanitize";
import { extraCopies } from "./utils/list";
import { merge } from "./store/merge";

const song = (id: string, title: string, artist = "Band", duration = 200): Track => ({
  id, title, artist, duration, coverUrl: "/icon-512.png", audioUrl: `/api/stream/${id}`, source: "youtube",
});

describe("duplicate songs in a playlist", () => {
  const extras = (songs: Track[]) => extraCopies(songs).map((t) => t.id);

  it("finds the same recording uploaded twice", () => {
    expect(
      extras([
        song("a", "Song"),
        song("b", "Band - Song (Official Video)", "Band - Topic", 204),
        song("c", "SONG [Official Audio]", "BandVEVO"),
        song("d", "Other"),
      ])
    ).toEqual(["b", "c"]);
  });

  it("keeps other takes on the song", () => {
    expect(
      extras([
        song("a", "Song"),
        song("b", "Song (Live)"),
        song("c", "Song (Official Live Video)"),
        song("d", "Song (Remix)"),
        song("e", "Song", "Someone Else"),
        song("f", "Song", "Band", 380),
      ])
    ).toEqual([]);
  });

  it("reads names in other alphabets", () => {
    expect(extras([song("a", "愛の歌", "歌手"), song("b", "恋の歌", "歌手"), song("c", "愛の歌", "歌手")])).toEqual(["c"]);
    expect(extras([song("a", "!!!"), song("b", "???")])).toEqual([]);
  });
});

describe("bookmarks", () => {
  beforeEach(() => usePlayerStore.setState({ bookmarks: [] }));

  it("saves a moment once, newest first, and removes it", () => {
    const store = usePlayerStore.getState();
    expect(store.addBookmark(song("a", "One"), 61)).toBe(true);
    expect(store.addBookmark(song("a", "One"), 62)).toBe(false);
    expect(store.addBookmark(song("a", "One"), 90)).toBe(true);
    const marks = usePlayerStore.getState().bookmarks;
    expect(marks.map((b) => b.at)).toEqual([90, 61]);
    usePlayerStore.getState().removeBookmark(marks[0].id);
    expect(usePlayerStore.getState().bookmarks.map((b) => b.at)).toEqual([61]);
  });

  it("keeps only sound entries from a saved file, and not too many", () => {
    const good = { id: "bm-1", at: 5, made: 1, track: song("a", "One") };
    const clean = sanitizePersisted({ bookmarks: [good, good, { id: "bm-2", at: "x", track: good.track }, { id: "bm-3", at: 4 }] });
    expect(clean.bookmarks).toEqual([expect.objectContaining({ id: "bm-1", at: 5 })]);
    const many = Array.from({ length: MAX_BOOKMARKS + 5 }, (_, i) => ({ ...good, id: `bm-${i}` }));
    expect(sanitizePersisted({ bookmarks: many }).bookmarks).toHaveLength(MAX_BOOKMARKS);
  });

  it("combines what two windows saved", () => {
    const mark = (id: string, at: number) => ({ id, at, made: 1, track: song("a", "One") });
    const base = [mark("1", 5)];
    const merged = merge(base, [mark("2", 5), ...base], [mark("3", 5), ...base]) as { id: string }[];
    expect(merged.map((b) => b.id).sort()).toEqual(["1", "2", "3"]);
  });
});
