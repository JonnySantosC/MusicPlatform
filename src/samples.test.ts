import { describe, expect, it } from "vitest";
import { newToYou, sampleQueries } from "./samples";
import type { Track } from "./store/player";
import type { LibrarySource } from "./store/library";

const song = (id: string, title = `Song ${id}`, artist = "Band"): Track => ({
  id, title, artist, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube",
});
const library = (artists: string[]): LibrarySource => ({
  tracks: [], favorites: [], favoriteTracks: [], playlists: [], recentlyPlayed: [], offlineTracks: {}, playHistory: [],
  playCounts: Object.fromEntries(artists.map((artist, i) => [`id${i}`, { count: 1, title: "t", artist }])),
});

describe("samples", () => {
  it("asks for music like your artists, or what is popular", () => {
    expect(sampleQueries(library(["A", "B", "C", "D"]), 0, (list) => list)).toEqual({
      radio: ["songs like A", "songs like B", "songs like C"],
      search: "/api/search?q=A&limit=20",
    });
    expect(sampleQueries(library([]), 1).radio).toEqual(["popular music mix", "new music this week"]);
    expect(sampleQueries(library([]), 9).search).toBe("/api/search?q=popular%20songs&limit=100");
  });

  it("leaves out compilations and scraps", () => {
    const long = { ...song("h", "One Hour Mix"), duration: 3600 };
    const tiny = { ...song("i", "Intro"), duration: 12 };
    const fine = { ...song("j", "Fine"), duration: 200 };
    expect(newToYou([long, tiny, fine], [], {}).map((t) => t.id)).toEqual(["j"]);
  });

  it("offers only songs that are new, allowed and not repeated", () => {
    const mine = [song("a", "Hello", "Band")];
    const found = [
      song("a"), // already yours
      song("x", "hello ", "Band - Topic"), // the same song under another id
      song("b"), song("b"), song("c", "Gone", "Nope"), song("d"), song("e"),
    ];
    const out = newToYou(found, mine, { blockedArtists: ["Nope"] }, [song("e")]);
    expect(out.map((t) => t.id)).toEqual(["b", "d"]);
  });
});
