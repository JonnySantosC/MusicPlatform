import { beforeEach, describe, expect, it } from "vitest";
import { episodeTrack, type Episode, type Show } from "./discover";
import { singleSongs, MOODS, GENRES } from "./moods";
import { newest } from "./newEpisodes";
import { rateOf, speedKey } from "./speed";
import { usePlayerStore, type Track } from "./store/player";
import { sanitizePersisted } from "./store/sanitize";

const song = (id: string, extra: Partial<Track> = {}): Track => ({
  id, title: id, artist: "Artist", duration: 200, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube", ...extra,
});
const show = (id: string): Show => ({ id, title: `Show ${id}`, author: "A", artwork: "" });
const store = () => usePlayerStore.getState();

describe("speed for each show", () => {
  beforeEach(() => usePlayerStore.setState({ playbackRate: 1.25, showSpeeds: {}, currentIndex: 0, tracks: [] }));
  const episode = episodeTrack(show("1"), { guid: "a", title: "One", date: null, duration: 0, description: "" });

  it("keeps a show's speed apart from music's", () => {
    usePlayerStore.setState({ tracks: [episode, song("s")] });
    expect(speedKey(episode)).toBe("Show 1");
    expect(rateOf(store())).toBe(1);
    store().setPlaybackRate(1.5);
    expect(rateOf(store())).toBe(1.5);
    expect(store().playbackRate).toBe(1.25);
    usePlayerStore.setState({ currentIndex: 1 });
    expect(rateOf(store())).toBe(1.25);
    store().setPlaybackRate(9);
    expect(store().playbackRate).toBe(2);
    expect(store().showSpeeds).toEqual({ "Show 1": 1.5 });
  });

  it("survives a save, without nonsense", () => {
    expect(sanitizePersisted({ showSpeeds: { a: 1.5, b: 40, c: "2" } }).showSpeeds).toEqual({ a: 1.5 });
  });
});

describe("new episodes", () => {
  const now = Date.parse("2026-03-31T00:00:00Z");
  const ep = (guid: string, day: number): Episode => ({
    guid, title: guid, date: new Date(Date.UTC(2026, 2, day)).toISOString(), duration: 100, description: "",
  });

  it("lists recent ones newest first, a few per show, without finished ones", () => {
    const feeds = [
      { show: show("1"), episodes: [ep("a", 30), ep("b", 29), ep("c", 28), ep("d", 27), { ...ep("x", 1), date: null }] },
      { show: show("2"), episodes: [ep("e", 31), ep("f", 20), { ...ep("old", 1), date: "2025-01-01T00:00:00Z" }] },
    ];
    const done = episodeTrack(show("2"), ep("f", 20)).id;
    const started = episodeTrack(show("1"), ep("a", 30)).id;
    const list = newest(feeds, { [done]: -1, [started]: 42 }, now);
    expect(list.map((e) => e.track.title)).toEqual(["e", "a", "b", "c"]);
    expect(list[1].at).toBe(42);
  });
});

describe("moods", () => {
  it("keeps single songs and drops long mixes", () => {
    const list = [
      song("good"), song("unknown", { duration: undefined }), song("short", { duration: 20 }),
      song("hour", { duration: 3600 }), song("m", { title: "Chill Mix 2026" }), song("h", { title: "3 Hours of calm" }),
      song("remix", { title: "Song (Remix)" }),
    ];
    expect(singleSongs(list).map((t) => t.id)).toEqual(["good", "unknown", "remix"]);
  });

  it("names each tile once", () => {
    const names = [...MOODS, ...GENRES].map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("keeping a playlist downloaded", () => {
  it("is remembered, and asking again brings removed songs back", () => {
    usePlayerStore.setState({ playlists: [{ id: "p", name: "P", tracks: [song("a"), song("b")] }], notKept: ["a", "z"] });
    store().setPlaylistKeep("p", true);
    expect(store().playlists[0].keep).toBe(true);
    expect(store().notKept).toEqual(["z"]);
    expect(sanitizePersisted({ playlists: store().playlists }).playlists?.[0].keep).toBe(true);
    store().setPlaylistKeep("p", false);
    expect(store().playlists[0].keep).toBeUndefined();
  });
});
