import { beforeEach, describe, expect, it } from "vitest";
import { pickNextIndex, usePlayerStore, type Track } from "./player";
import { changesFromOtherWindow } from "./persist";
import { sanitizePersisted } from "./sanitize";
import { smartPlaylists, topArtists } from "./library";
import { groupByFolder, inOrderOf, putBack } from "../utils/list";

const song = (id: string): Track => ({
  id,
  title: `Song ${id}`,
  artist: "Artist",
  coverUrl: "",
  audioUrl: `/api/stream/${id}`,
  source: "youtube",
});

const initial = usePlayerStore.getState();
const store = () => usePlayerStore.getState();

beforeEach(() => usePlayerStore.setState(initial, true));

describe("queue", () => {
  it("drops duplicate songs and starts on the chosen one", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("a"), song("c")], 3);
    expect(store().tracks.map((t) => t.id)).toEqual(["a", "b", "c"]);
    expect(store().tracks[store().currentIndex].id).toBe("c");
  });

  it("does not claim to play an empty queue", () => {
    store().setIsPlaying(true);
    expect(store().isPlaying).toBe(false);
  });

  it("stops at the end unless repeat is on", () => {
    store().replaceQueueAndPlay([song("a"), song("b")], 1);
    store().nextTrack();
    expect(store().isPlaying).toBe(false);

    store().replaceQueueAndPlay([song("a"), song("b")], 1);
    store().cycleRepeat();
    store().nextTrack();
    expect(store().currentIndex).toBe(0);
  });

  it("never picks the current song again when shuffling", () => {
    const state = {
      tracks: [song("a"), song("b"), song("c")],
      currentIndex: 2,
      shuffle: true,
      repeat: "off" as const,
      favorites: ["a"],
      playCounts: {},
    };
    for (let i = 0; i < 200; i++) {
      for (const smartShuffle of [true, false]) {
        const next = pickNextIndex({ ...state, smartShuffle });
        expect([0, 1]).toContain(next);
      }
    }
  });
});

describe("saved data", () => {
  it("rejects values of the wrong type and clamps numbers", () => {
    const clean = sanitizePersisted({
      volume: "abc",
      playbackRate: 99,
      eqBands: [1, 2, 3, "x", 5, 6, 7, 8, 9, 10],
      tracks: [song("a"), null, { id: 5 }, song("a")],
      repeat: "sometimes",
      playlists: "nope",
      favorites: ["a", 3, "a"],
    });
    expect(clean.volume).toBeUndefined();
    expect(clean.playbackRate).toBe(2);
    expect(clean.eqBands).toBeUndefined();
    expect(clean.tracks?.map((t) => t.id)).toEqual(["a"]);
    expect(clean.repeat).toBeUndefined();
    expect(clean.playlists).toBeUndefined();
    expect(clean.favorites).toEqual(["a"]);
  });

  it("round-trips a backup", () => {
    store().replaceQueueAndPlay([song("a"), song("b")], 1);
    store().toggleFavorite(song("a"));
    store().createPlaylistWithTracks("Mine", [song("b")]);
    store().markDownloaded(song("a"));
    const backup = store().exportData();

    usePlayerStore.setState(initial, true);
    expect(store().importData(backup)).toBe(true);
    expect(store().tracks.map((t) => t.id)).toEqual(["a", "b"]);
    expect(store().currentIndex).toBe(1);
    expect(store().favorites).toEqual(["a"]);
    expect(store().playlists[0].name).toBe("Mine");
    expect(Object.keys(store().offlineTracks)).toEqual(["a"]);
  });

  it("takes likes from another window but keeps its own queue", () => {
    store().replaceQueueAndPlay([song("mine")], 0);
    const other = JSON.stringify({ tracks: [song("theirs")], volume: 0.1, favorites: ["x"] });
    expect(changesFromOtherWindow(other, store())).toEqual({ favorites: ["x"] });
    expect(changesFromOtherWindow("broken", store())).toBeNull();
  });

  it("refuses files that are not backups", () => {
    expect(store().importData("not json")).toBe(false);
    expect(store().importData('{"hello":1}')).toBe(false);
  });
});

describe("saved EQ sounds", () => {
  it("saves, applies, overwrites and deletes", () => {
    store().setEQBand(0, 5);
    expect(store().saveEQPreset("  My bass  ")).toBeNull();
    expect(store().eqPreset).toBe("My bass");

    store().applyEQPreset("Flat");
    store().applyEQPreset("My bass");
    expect(store().eqBands[0]).toBe(5);

    store().setEQBand(0, 7);
    store().saveEQPreset("my BASS");
    expect(store().customEqPresets.map((p) => p.bands[0])).toEqual([7]);

    store().deleteEQPreset("my BASS");
    expect(store().customEqPresets).toEqual([]);
    expect(store().eqPreset).toBe("Custom");
  });

  it("refuses empty and built-in names", () => {
    expect(store().saveEQPreset("   ")).toMatch(/name/i);
    expect(store().saveEQPreset("rock")).toMatch(/built-in/);
    expect(store().saveEQPreset("Custom")).toMatch(/built-in/);
  });

  it("survives a backup and drops broken entries", () => {
    store().saveEQPreset("Mine");
    store().setLyricOffset("song", 1.5);
    store().replaceQueueAndPlay([song("a")]);
    const backup = store().exportData();
    usePlayerStore.setState(initial, true);
    store().importData(backup);
    expect(store().customEqPresets[0].name).toBe("Mine");
    expect(store().lyricOffsets).toEqual({ song: 1.5 });

    const clean = sanitizePersisted({
      customEqPresets: [{ name: "x", bands: [1] }, null, { name: "", bands: [] }],
      lyricOffsets: { a: 9999, b: "soon", c: 0 },
    });
    expect(clean.customEqPresets).toEqual([]);
    expect(clean.lyricOffsets).toEqual({ a: 600 });
  });
});

describe("lyric timing", () => {
  it("forgets a song once it is back to zero and stays in range", () => {
    store().setLyricOffset("a", -0.5);
    store().setLyricOffset("b", 1000);
    expect(store().lyricOffsets).toEqual({ a: -0.5, b: 600 });
    store().setLyricOffset("a", 0);
    expect(store().lyricOffsets).toEqual({ b: 600 });
  });
});

describe("smart playlists", () => {
  it("builds lists from listening history", () => {
    const now = Date.now();
    const lists = smartPlaylists(
      {
        tracks: [song("a"), song("b"), song("c")],
        favorites: ["b", "c"],
        favoriteTracks: [song("b"), song("c")],
        playlists: [],
        recentlyPlayed: [],
        offlineTracks: {},
        playCounts: {
          a: { count: 3, title: "A", artist: "x" },
          b: { count: 1, title: "B", artist: "x" },
        },
        playHistory: [
          { id: "a", at: now - 1000 },
          { id: "a", at: now - 90_000 },
          { id: "b", at: now - 40 * 24 * 60 * 60 * 1000 },
        ],
      },
      now
    );
    const ids = Object.fromEntries(lists.map((l) => [l.id, l.tracks.map((t) => t.id)]));
    expect(ids["on-repeat"]).toEqual(["a"]);
    expect(ids["rediscover"]).toEqual(["b", "c"]);
    expect(ids["recently-liked"]).toEqual(["c", "b"]);
    expect(ids["never-played"]).toEqual(["c"]);
  });
});

describe("two windows", () => {
  it("combines likes added in both before either had saved", () => {
    const base = { ...store(), favorites: ["old"] };
    const here = { ...store(), favorites: ["old", "here"] };
    const patch = changesFromOtherWindow(JSON.stringify({ favorites: ["old", "there"] }), here, base);
    expect(patch?.favorites).toEqual(["old", "here", "there"]);
  });
});

describe("playback edges", () => {
  it("starts the only song again with repeat all", () => {
    store().replaceQueueAndPlay([song("a")], 0);
    usePlayerStore.setState({ repeat: "all" });
    const before = store().restartEpoch;
    store().nextTrack();
    expect(store().restartEpoch).toBe(before + 1);
  });

  it("moves to the following song when the current one is removed", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c")], 1);
    store().removeFromQueue(1);
    expect(store().tracks[store().currentIndex].id).toBe("c");
    expect(store().isPlaying).toBe(true);
  });

  it("stops when the last song is removed while it plays", () => {
    store().replaceQueueAndPlay([song("a"), song("b")], 1);
    store().removeFromQueue(1);
    expect(store().currentIndex).toBe(0);
    expect(store().isPlaying).toBe(false);
  });
});

describe("restoring a backup", () => {
  it("replaces the library rather than mixing the two", () => {
    usePlayerStore.setState({ blockedArtists: ["Someone"], pins: [{ type: "artist", id: "x" }] });
    expect(store().importData(JSON.stringify({ version: 10, favorites: [] }))).toBe(true);
    expect(store().blockedArtists).toEqual([]);
    expect(store().pins).toEqual([]);
  });

  it("cuts very long names", () => {
    const long = { ...song("a"), title: "t".repeat(5000), coverUrl: `data:${"x".repeat(9000)}` };
    const track = sanitizePersisted({ tracks: [long] }).tracks![0];
    expect(track.title).toHaveLength(300);
    expect(track.coverUrl).toBe("");
  });
});

describe("several songs at once", () => {
  const ids = () => store().tracks.map((t) => t.id);
  const playingId = () => store().tracks[store().currentIndex]?.id;

  it("lines songs up after the current one, in the order given", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c"), song("d")], 1);
    store().playNextMany([song("d"), song("a"), song("b"), song("e")]);
    expect(ids()).toEqual(["b", "d", "a", "e", "c"]);
    expect(playingId()).toBe("b");
  });

  it("removes songs and keeps the playing one playing", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c"), song("d")], 2);
    store().removeFromQueueMany(new Set(["a", "d"]));
    expect(ids()).toEqual(["b", "c"]);
    expect(playingId()).toBe("c");
    expect(store().isPlaying).toBe(true);
  });

  it("moves on when the playing song is removed, and stops at the end", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c"), song("d")], 1);
    store().removeFromQueueMany(new Set(["b", "c"]));
    expect(playingId()).toBe("d");
    expect(store().isPlaying).toBe(true);
    store().removeFromQueueMany(new Set(["d"]));
    expect(ids()).toEqual(["a"]);
    expect(store().isPlaying).toBe(false);
    store().removeFromQueueMany(new Set(["a"]));
    expect(ids()).toEqual([]);
    expect(store().currentIndex).toBe(0);
  });

  it("reshuffles only what is still to come", () => {
    const list = ["a", "b", "c", "d", "e", "f"].map(song);
    store().replaceQueueAndPlay(list, 2);
    store().reshuffleUpNext();
    expect(ids().slice(0, 3)).toEqual(["a", "b", "c"]);
    expect(ids().slice(3).sort()).toEqual(["d", "e", "f"]);
    expect(playingId()).toBe("c");
  });

  it("adds songs to a playlist once each", () => {
    const id = store().createPlaylist("Mine");
    store().addTracksToPlaylist(id, [song("a"), song("b")]);
    store().addTracksToPlaylist(id, [song("b"), song("c")]);
    expect(store().playlists.find((p) => p.id === id)!.tracks.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });
});

describe("lyric adjustments", () => {
  it("remembers which version was adjusted", () => {
    store().setLyricOffset("a", 1.5, "v7");
    expect(store().lyricOffsets.a).toBe(1.5);
    expect(store().lyricVersions.a).toBe("v7");
    store().setLyricOffset("a", 0);
    expect(store().lyricOffsets.a).toBeUndefined();
    expect(store().lyricVersions.a).toBe("v7");
  });
});

describe("playlist folders", () => {
  it("files a playlist, survives a reload, and takes it out again", () => {
    const id = store().createPlaylist("Road");
    store().setPlaylistFolder(id, "  Trips  ");
    const saved = sanitizePersisted(JSON.parse(store().exportData()));
    expect(saved.playlists?.[0].folder).toBe("Trips");
    store().setPlaylistFolder(id, "");
    expect(store().playlists[0].folder).toBeUndefined();
  });

  it("lists folders by name, then the rest as they were", () => {
    const lists = [{ n: 1 }, { n: 2, folder: "Zed" }, { n: 3, folder: "Abc" }, { n: 4 }, { n: 5, folder: "Zed" }];
    expect(groupByFolder(lists).map((g) => [g.folder, g.lists.map((l) => l.n)])).toEqual([["Abc", [3]], ["Zed", [2, 5]], [null, [1, 4]]]);
  });
});

describe("undoing a removal later on", () => {
  const ids = () => store().tracks.map((t) => t.id);
  const snap = () => ({ tracks: store().tracks, currentIndex: store().currentIndex });

  it("puts everything back as it was when nothing has happened since", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c")], 1);
    const before = snap();
    store().removeFromQueueMany(new Set(["b"]));
    store().undoQueueRemoval(before, snap());
    expect(ids()).toEqual(["a", "b", "c"]);
    expect(store().currentIndex).toBe(1);
  });

  it("keeps songs added since and stays on the one playing", () => {
    store().replaceQueueAndPlay([song("a"), song("b"), song("c")], 0);
    const before = snap();
    store().removeFromQueueMany(new Set(["b"]));
    const after = snap();
    store().addToQueue(song("d"));
    store().nextTrack();
    store().undoQueueRemoval(before, after);
    expect(ids()).toEqual(["a", "b", "c", "d"]);
    expect(store().tracks[store().currentIndex].id).toBe("c");
  });

  it("brings a cleared queue back around what was started since", () => {
    store().replaceQueueAndPlay([song("a"), song("b")], 0);
    const before = snap();
    store().clearQueue();
    const after = snap();
    store().playTrackNow(song("z"));
    store().undoQueueRemoval(before, after);
    expect(ids()).toEqual(["a", "b", "z"]);
    expect(store().tracks[store().currentIndex].id).toBe("z");
  });

  it("restores the old order without losing new songs", () => {
    const list = (all: string) => [...all].map((id) => ({ id }));
    expect(inOrderOf(list("cdab"), list("abc")).map((t) => t.id)).toEqual(["a", "b", "c", "d"]);
    expect(putBack(list("acx"), list("abc")).map((t) => t.id)).toEqual(["a", "b", "c", "x"]);
  });

  it("notices a new list that starts on the same song", () => {
    store().replaceQueueAndPlay([song("a")], 0);
    const before = store().queueEpoch;
    store().replaceQueueAndPlay([song("a")], 0);
    expect(store().queueEpoch).toBe(before + 1);
  });
});

describe("playlist picture, description and leaving out of mixes", () => {
  const picture = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

  it("keeps them through a save, and drops anything that is not a picture", () => {
    const id = store().createPlaylist("Road");
    store().setPlaylistLook(id, { cover: picture, about: "  Long drives  " });
    store().setPlaylistNoTaste(id, true);
    const saved = sanitizePersisted(JSON.parse(store().exportData()));
    expect(saved.playlists?.[0]).toMatchObject({ cover: picture, about: "Long drives", noTaste: true });
    const bad = JSON.parse(store().exportData());
    bad.playlists[0].cover = "https://evil.example/x.png";
    expect(sanitizePersisted(bad).playlists?.[0].cover).toBeUndefined();
    store().setPlaylistLook(id, { cover: "", about: "" });
    expect(store().playlists[0]).toMatchObject({ cover: undefined, about: undefined, noTaste: true });
  });

  it("leaves excluded songs out of what mixes are made from", () => {
    const id = store().createPlaylist("Sleep");
    store().addTrackToPlaylist(id, { ...song("lull"), artist: "Sleepy" });
    usePlayerStore.setState({
      playCounts: {
        lull: { count: 50, title: "Lull", artist: "Sleepy" },
        kids: { count: 30, title: "Kids", artist: "Kiddo" },
        mine: { count: 2, title: "Mine", artist: "Band" },
      },
    });
    expect(topArtists(store(), 3)).toEqual(["Sleepy", "Kiddo", "Band"]);
    store().setPlaylistNoTaste(id, true);
    store().toggleTasteSkip("kids");
    expect(topArtists(store(), 3)).toEqual(["Band"]);
    // Nothing is deleted: only the suggestions look away.
    expect(store().playCounts.lull.count).toBe(50);
    store().toggleTasteSkip("kids");
    expect(topArtists(store(), 3)).toEqual(["Kiddo", "Band"]);
  });
});
