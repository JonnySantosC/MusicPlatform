import { describe, expect, it } from "vitest";
import { freshShuffle, rested } from "./utils/heard";
import { anotherCopy, songName } from "./picking";
import { pickNextIndex, usePlayerStore, type Track } from "./store/player";

const song = (id: string, title = id, artist = "Artist", duration = 200): Track => ({
  id, title, artist, duration, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube",
});

describe("shuffle", () => {
  const when = (history: Record<string, number>) => (id: string) => history[id] ?? 0;

  it("takes the unheard first, then those heard longest ago", () => {
    const at = when({ a: 30, b: 10, c: 20 });
    expect(rested(["a", "b", "d"], at)).toEqual(["d"]);
    expect(rested(["a", "b", "c"], at)).toEqual(["b"]);
  });

  it("plays every song once before any comes back", () => {
    const tracks = Array.from({ length: 12 }, (_, i) => song(`s${i}`));
    for (const smartShuffle of [true, false]) {
      const history: { id: string; at: number }[] = [{ id: "s0", at: 1 }];
      let current = 0;
      const heard = new Set(["s0"]);
      for (let turn = 1; turn < tracks.length; turn++) {
        current = pickNextIndex({
          tracks, currentIndex: current, shuffle: true, smartShuffle, repeat: "off",
          favorites: ["s1"], playCounts: { s1: { count: 50 } }, playHistory: history,
        })!;
        expect(heard.has(tracks[current].id)).toBe(false);
        heard.add(tracks[current].id);
        history.push({ id: tracks[current].id, at: turn + 1 });
      }
    }
  });

  it("puts what you just heard at the end of a shuffle", () => {
    const list = ["a", "b", "c", "d", "e", "f"].map((id) => song(id));
    for (let i = 0; i < 50; i++) {
      const order = freshShuffle(list, when({ a: 9, b: 8 })).map((t) => t.id);
      expect(order.slice(-2).sort()).toEqual(["a", "b"]);
    }
  });
});

describe("another copy of a song that is gone", () => {
  const lost = song("old", "Daft Punk - One More Time (Official Video)", "Daft Punk - Topic", 320);

  it("reads the song and artist out of the upload's labels", () => {
    expect(songName(lost)).toEqual({ title: "One More Time", artist: "Daft Punk", duration: 320 });
  });

  it("takes the same song, never a different one or the dead upload", () => {
    const other = song("x", "Around the World", "Daft Punk", 320);
    const stranger = song("y", "One More Time", "Some Cover Band", 150);
    const right = song("z", "One More Time", "Daft Punk", 322);
    expect(anotherCopy([lost, other, stranger, right], lost)?.id).toBe("z");
    expect(anotherCopy([lost, other, stranger], lost)).toBeNull();
  });

  it("is swapped in wherever the old one was", () => {
    const store = usePlayerStore.getState;
    store().replaceQueueAndPlay([song("a"), song("old"), song("c")], 1);
    store().createPlaylistWithTracks("Mine", [song("old"), song("c")]);
    store().toggleFavorite(song("old"));
    store().replaceTrack("old", song("new"));
    expect(store().tracks.map((t) => t.id)).toEqual(["a", "new", "c"]);
    expect(store().currentIndex).toBe(1);
    expect(store().playlists.at(-1)!.tracks.map((t) => t.id)).toEqual(["new", "c"]);
    expect(store().favorites).toContain("new");
    expect(store().favorites).not.toContain("old");
  });
});
