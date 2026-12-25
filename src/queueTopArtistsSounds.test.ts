import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore, type Track } from "./store/player";
import { topArtists } from "./store/library";
import { noise, SOUNDS, wav } from "./ambient";

const song = (id: string, artist = "Artist"): Track => ({ id, title: id, artist, coverUrl: "", audioUrl: `/a/${id}` });
const queue = () => usePlayerStore.getState().tracks.map((t) => t.id).join(" ");
const playing = () => usePlayerStore.getState().tracks[usePlayerStore.getState().currentIndex].id;
const start = (current: number) => usePlayerStore.setState({ tracks: ["a", "b", "c", "d"].map((id) => song(id)), currentIndex: current });
const next = (id: string) => {
  usePlayerStore.getState().playNext(song(id));
  return [queue(), playing()];
};

// Each case starts from an untouched store.
const fresh = usePlayerStore.getState();
beforeEach(() => usePlayerStore.setState(fresh, true));

describe("Play Next", () => {
  it("puts an earlier song right after the one playing", () => {
    start(1);
    expect(next("a")).toEqual(["b a c d", "b"]);
    start(3);
    expect(next("a")).toEqual(["b c d a", "d"]);
  });

  it("moves a later or new song up, and leaves the playing one where it is", () => {
    start(1);
    expect(next("d")).toEqual(["a b d c", "b"]);
    start(1);
    expect(next("e")).toEqual(["a b e c d", "b"]);
    start(1);
    expect(next("b")).toEqual(["a b c d", "b"]);
  });
});

describe("top artists", () => {
  it("breaks ties with the newest like first", () => {
    usePlayerStore.setState({ favorites: [], favoriteTracks: [], playCounts: {}, playlists: [] });
    for (const artist of ["A", "B", "C"]) usePlayerStore.getState().toggleFavorite(song(artist, artist));
    expect(topArtists(usePlayerStore.getState(), 8)).toEqual(["C", "B", "A"]);
  });
});

describe("background sounds", () => {
  it("makes a loop for each sound that stays in range and joins up", () => {
    let seed = 1;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (const sound of SOUNDS) {
      const loop = noise(sound, random);
      expect(loop.length).toBe(22050 * 20);
      let loud = 0;
      for (const v of loop) loud = Math.max(loud, Math.abs(v));
      expect(loud).toBeGreaterThan(0.05);
      expect(loud).toBeLessThanOrEqual(1);
      // No jump where the end meets the start, beyond what neighbours have.
      let step = 0;
      for (let i = 1; i < loop.length; i++) step = Math.max(step, Math.abs(loop[i] - loop[i - 1]));
      expect(Math.abs(loop[0] - loop[loop.length - 1])).toBeLessThanOrEqual(step);
    }
    const file = new DataView(wav(new Float32Array([0, 1, -1])));
    expect([file.byteLength, file.getInt16(46, true), file.getInt16(48, true)]).toEqual([50, 32767, -32767]);
  });
});
