import { beforeEach, describe, expect, it } from "vitest";
import { pickNextIndex, usePlayerStore, type Track } from "./player";
import { artistName, isBlocked } from "./blocking";
import { sanitizePersisted } from "./sanitize";

const song = (id: string, artist = `Artist ${id}`): Track => ({
  id,
  title: `Song ${id}`,
  artist,
  coverUrl: "",
  audioUrl: `/api/stream/${id}`,
  source: "youtube",
});

const initial = usePlayerStore.getState();
const store = () => usePlayerStore.getState();
const current = () => store().tracks[store().currentIndex]?.id;

beforeEach(() => usePlayerStore.setState(initial, true));

describe("blocking", () => {
  it("treats 'Name - Topic' as the same artist, ignoring case", () => {
    expect(artistName("Daft Punk - Topic")).toBe("Daft Punk");
    expect(isBlocked(song("a", "daft punk"), { blockedArtists: ["Daft Punk - Topic"] })).toBe(true);
  });

  it("ends a snooze on time", () => {
    const list = { blockedSongs: { a: { title: "", artist: "", until: 1000 } } };
    expect(isBlocked(song("a"), list, 999)).toBe(true);
    expect(isBlocked(song("a"), list, 1001)).toBe(false);
  });

  it("passes over blocked songs going forwards and backwards", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c")], 0);
    store().blockSong(song("b"));
    store().nextTrack();
    expect(current()).toBe("c");
    store().prevTrack();
    expect(current()).toBe("a");
  });

  it("skips at once when the playing song is blocked, even on repeat-one", () => {
    store().replaceQueueAndPlay([song("a"), song("b")], 0);
    store().cycleRepeat();
    store().cycleRepeat();
    store().blockArtist("Artist a");
    expect(current()).toBe("b");
    expect(store().isPlaying).toBe(true);
    store().blockSong(song("b"));
    expect(store().isPlaying).toBe(false);
  });

  it("never shuffles onto a blocked song", () => {
    const state = {
      tracks: [song("a"), song("b"), song("c")],
      currentIndex: 0,
      shuffle: true,
      repeat: "off" as const,
      favorites: [],
      playCounts: {},
      blockedArtists: ["Artist b"],
    };
    for (let i = 0; i < 100; i++) {
      expect(pickNextIndex({ ...state, smartShuffle: i % 2 === 0 })).toBe(2);
    }
    expect(pickNextIndex({ ...state, blockedArtists: ["Artist a", "Artist b", "Artist c"], smartShuffle: true })).toBeNull();
  });

  it("leaves blocked songs out of generated mixes", () => {
    store().blockSong(song("a"));
    expect(store().playMix([song("a"), song("b")])).toBe(true);
    expect(store().tracks.map((t) => t.id)).toEqual(["b"]);
    expect(store().playMix([song("a")])).toBe(false);
  });

  it("drops finished snoozes and junk from saved data", () => {
    const clean = sanitizePersisted({
      blockedSongs: {
        old: { until: 1 },
        kept: { title: "T", artist: "A", until: null },
        bad: { until: "x" },
      },
      blockedArtists: ["A", "a - Topic", 5, ""],
    });
    expect(Object.keys(clean.blockedSongs ?? {})).toEqual(["kept"]);
    expect(clean.blockedArtists).toEqual(["A"]);
  });
});

describe("undo helpers", () => {
  it("puts a queue song back without changing what plays", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c")], 2);
    store().removeFromQueue(0);
    store().insertInQueue(song("a"), 0);
    expect(store().tracks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(current()).toBe("c");
  });

  it("restores a deleted playlist in place", () => {
    store().createPlaylistWithTracks("one", [song("a")]);
    store().createPlaylistWithTracks("two", []);
    const first = store().playlists[0];
    store().deletePlaylist(first.id);
    store().restorePlaylist(first, 0);
    store().restorePlaylist(first, 0);
    expect(store().playlists.map((p) => p.name)).toEqual(["one", "two"]);
  });
});
