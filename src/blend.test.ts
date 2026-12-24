import { describe, expect, it } from "vitest";
import { blendMix, blendTarget, myTaste, readTasteCode, sharedArtists, tasteCode, tasteMatch, type Taste } from "./blend";
import { flowMix } from "./picking";
import { youtubeTrack } from "./store/library";

const song = (n: number, artist = "Band") => ({ id: `video${String(n).padStart(6, "0")}`, title: `Song ${n}`, artist });
const taste = (name: string, numbers: number[], artists: string[]): Taste => ({ name, artists, songs: numbers.map((n) => song(n)) });

describe("blend codes", () => {
  it("survive the trip, accents and emoji included, inside a message", () => {
    const mine = { name: "Zoë 🎧", artists: ["Beyoncé", "방탄소년단"], songs: [song(1, "Beyoncé")] };
    const code = tasteCode(mine);
    expect(code).toMatch(/^MONKEY-BLEND:[A-Za-z0-9_-]+$/);
    expect(readTasteCode(`Blend with me:\n${code}\n`)).toEqual(mine);
  });

  it("refuse anything that is not a clean code", () => {
    const raw = (data: unknown) => "MONKEY-BLEND:" + btoa(JSON.stringify(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(readTasteCode("hello")).toBeNull();
    expect(readTasteCode("MONKEY-BLEND:%%%")).toBeNull();
    expect(readTasteCode("MONKEY-BLEND:aGVsbG8")).toBeNull();
    expect(readTasteCode(raw({ v: 2, a: [], s: [] }))).toBeNull();
    expect(readTasteCode(raw({ v: 1, a: [], s: [["../../etc", "x", "y"]] }))).toBeNull();
    const huge = readTasteCode(raw({ v: 1, n: "x".repeat(500), a: Array(99).fill("A"), s: [["abcdefghijk", "<img src=x>", 5]] }))!;
    expect(huge.name).toHaveLength(30);
    expect(huge.artists).toHaveLength(15);
    expect(huge.songs[0]).toEqual({ id: "abcdefghijk", title: "<img src=x>", artist: "Unknown Artist" });
  });

  it("are made from liked and played YouTube songs only", () => {
    const liked = youtubeTrack("likedlikedA", "Liked", "Band");
    const file = { id: "local-1", title: "File", artist: "Band", coverUrl: "", audioUrl: "x", source: "local" as const };
    const lib = {
      tracks: [], playlists: [], recentlyPlayed: [], offlineTracks: {}, playHistory: [],
      favorites: [liked.id, file.id], favoriteTracks: [liked, file],
      playCounts: { playedplaye: { title: "Played", artist: "Other", count: 3 } },
    };
    expect(myTaste(lib, "  Me ").songs.map((s) => s.title)).toEqual(["Liked", "Played"]);
    expect(myTaste(lib, "  Me ").name).toBe("Me");
  });
});

describe("blend mix", () => {
  const mine = taste("me", [1, 2, 3], ["Daft Punk", "Adele"]);
  const theirs = taste("them", [3, 4, 5, 6], ["adele", "Queen", "Muse"]);

  it("starts with what you share, then takes turns", () => {
    const fresh = [youtubeTrack("freshfresh1", "New", "Someone")];
    expect(blendMix(mine, theirs, fresh).map((t) => t.title)).toEqual(["Song 3", "Song 4", "Song 1", "New", "Song 5", "Song 2", "Song 6"]);
    expect(blendMix(mine, theirs, fresh, 2)).toHaveLength(2);
  });

  it("measures the overlap of artists", () => {
    expect(sharedArtists(mine, theirs)).toEqual(["adele"]);
    expect(tasteMatch(mine, theirs)).toBe(50);
    expect(tasteMatch(mine, taste("x", [], []))).toBe(0);
  });
});

describe("tuning My Flow", () => {
  const t = (name: string) => youtubeTrack(name.padEnd(11, "0"), name, "Band");
  const liked = [t("a"), t("b")];
  const played = [t("b"), t("c"), t("d"), t("e"), t("f")];
  const fresh = [t("x"), t("a"), t("y")];
  const names = (tune: "familiar" | "balanced" | "discover") => flowMix(tune, liked, played, fresh).map((s) => s.title).join("");

  it("leans the way you choose", () => {
    expect(names("balanced")).toBe("axby");
    expect(names("familiar")).toBe("abcdxef");
    expect(names("discover")).toBe("xy");
  });

  it("still plays something for a new listener", () => {
    expect(flowMix("familiar", [], [], fresh)).toHaveLength(3);
    expect(flowMix("discover", [], [], fresh)).toHaveLength(3);
  });
});

describe("who a blend belongs to", () => {
  const sam = (id?: string): Taste => ({ ...taste("Sam", [1], ["A"]), id });

  it("keeps two people with one name apart", () => {
    const lists = [{ id: "p1", name: "Blend with Sam" }];
    const made = { aaaaaaaa: "p1" };
    expect(blendTarget(lists, made, sam("aaaaaaaa"))).toEqual({ id: "p1", title: "Blend with Sam" });
    expect(blendTarget(lists, made, sam("bbbbbbbb"))).toEqual({ id: null, title: "Blend with Sam (2)" });
  });

  it("never writes over a playlist it did not make", () => {
    const lists = [{ id: "p9", name: "Blend with Sam" }];
    expect(blendTarget(lists, {}, sam())).toEqual({ id: null, title: "Blend with Sam (2)" });
  });

  it("carries the person in the code", () => {
    expect(readTasteCode(tasteCode(sam("0123456789abcdef")))?.id).toBe("0123456789abcdef");
    expect(readTasteCode(tasteCode(sam()))?.id).toBeUndefined();
  });

  it("shares the newest likes first", () => {
    const liked = [youtubeTrack("newest00001", "Newest", "A"), youtubeTrack("oldest00001", "Oldest", "A")];
    const lib = { tracks: [], favorites: liked.map((t) => t.id), favoriteTracks: liked, playlists: [], recentlyPlayed: [], offlineTracks: {}, playCounts: {}, playHistory: [] };
    expect(myTaste(lib, "me").songs.map((s) => s.title)).toEqual(["Newest", "Oldest"]);
  });
});
