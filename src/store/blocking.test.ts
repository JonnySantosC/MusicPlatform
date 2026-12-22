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

describe("private session and history", () => {
  it("remembers nothing while private", () => {
    store().togglePrivateSession();
    store().recordPlay(song("a"));
    store().addSearch("secret");
    expect(store().playCounts).toEqual({});
    expect(store().playHistory).toEqual([]);
    expect(store().recentSearches).toEqual([]);
    store().togglePrivateSession();
    store().recordPlay(song("a"));
    expect(store().playHistory).toHaveLength(1);
  });

  it("removes one entry and clears the list but keeps play counts", () => {
    store().recordPlay(song("a"));
    store().recordPlay(song("b"));
    store().removeHistoryEntry(store().playHistory[0]);
    expect(store().playHistory.map((h) => h.id)).toEqual(["a"]);
    store().clearHistory();
    expect(store().playHistory).toEqual([]);
    expect(store().playCounts.b.count).toBe(1);
  });

  it("keeps recent searches short and without repeats", () => {
    for (let i = 0; i < 12; i++) store().addSearch(`q${i}`);
    store().addSearch("Q11 ");
    expect(store().recentSearches).toHaveLength(8);
    expect(store().recentSearches.slice(0, 2)).toEqual(["Q11", "q10"]);
  });

  it("pins up to twelve and unpins", () => {
    for (let i = 0; i < 12; i++) expect(store().togglePin({ type: "artist", id: `a${i}` })).toBe(true);
    expect(store().togglePin({ type: "artist", id: "extra" })).toBe(false);
    store().togglePin({ type: "artist", id: "a0" });
    expect(store().pins).toHaveLength(11);
  });
});
