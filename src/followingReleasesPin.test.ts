import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOST_PLACES, withPlace, type Place } from "./places";
import { newestFirst } from "./useReleases";
import { addProfile, cleanRegistry, isPin, opens, readRegistry, setPin } from "./profiles";
import { usePlayerStore } from "./store/player";
import { sanitizePersisted } from "./store/sanitize";

const store = () => usePlayerStore.getState();
const album = { id: "1", title: "Al", artist: "Ar", artwork: "a.jpg", year: "2026", songs: 9 };

describe("following and saving", () => {
  beforeEach(() => usePlayerStore.setState({ followedArtists: [], savedAlbums: [], recentPlaces: [], privateSession: false }));

  it("follows an artist once, however the name is written", () => {
    store().toggleFollowArtist("Luis Miguel - Topic");
    expect(store().followedArtists).toEqual(["Luis Miguel"]);
    store().toggleFollowArtist("luis miguel");
    expect(store().followedArtists).toEqual([]);
    store().toggleFollowArtist("  ");
    expect(store().followedArtists).toEqual([]);
  });

  it("keeps an album's details and drops anything extra", () => {
    store().toggleSavedAlbum({ ...album, tracks: [1, 2] } as typeof album);
    expect(store().savedAlbums).toEqual([album]);
    store().toggleSavedAlbum(album);
    expect(store().savedAlbums).toEqual([]);
  });

  it("survives a save, without nonsense", () => {
    const clean = sanitizePersisted({
      followedArtists: ["A", "a", 3, ""],
      savedAlbums: [album, { id: "" }, null],
      recentPlaces: [{ type: "album", id: "1", name: "Al" }, { type: "virus", id: "2", name: "x" }, { type: "mood" }],
    });
    expect(clean.followedArtists).toHaveLength(1);
    expect(clean.savedAlbums).toEqual([album]);
    expect(clean.recentPlaces).toEqual([{ type: "album", id: "1", name: "Al" }]);
  });
});

describe("jump back in", () => {
  const place = (id: string): Place => ({ type: "playlist", id, name: id });

  it("puts the latest first, each once, a handful", () => {
    let places: Place[] = [];
    for (let i = 0; i < 20; i++) places = withPlace(places, place(`p${i}`));
    expect(places).toHaveLength(MOST_PLACES);
    places = withPlace(places, place("p15"));
    expect(places.map((p) => p.id).slice(0, 2)).toEqual(["p15", "p19"]);
    expect(places).toHaveLength(MOST_PLACES);
    expect(withPlace(places, { type: "album", id: "p15", name: "x" })[1].type).toBe("playlist");
  });

  it("remembers nothing in a private session", () => {
    usePlayerStore.setState({ recentPlaces: [], privateSession: true });
    store().rememberPlace(place("secret"));
    expect(store().recentPlaces).toEqual([]);
    usePlayerStore.setState({ privateSession: false });
  });
});

describe("new releases", () => {
  it("are listed newest first, each once", () => {
    const at = (id: string, releaseDate?: string) => ({ ...album, id, releaseDate });
    expect(newestFirst([at("a", "2026-01-01"), at("b", "2026-03-01"), at("a", "2026-01-01"), at("c")]).map((a) => a.id))
      .toEqual(["b", "a", "c"]);
  });
});

describe("a profile's PIN", () => {
  const saved = new Map<string, string>();
  beforeEach(() => {
    saved.clear();
    vi.stubGlobal("window", {
      localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is asked for, never stored as typed, and can be taken off", () => {
    const user = addProfile("Sam")!;
    setPin(user.id, "4821");
    const locked = readRegistry().list.find((p) => p.id === user.id)!;
    expect(locked.lock).toBeTruthy();
    expect([...saved.values()].join()).not.toContain("4821");
    expect(opens(locked, "4821")).toBe(true);
    expect(opens(locked, "0000")).toBe(false);
    setPin(user.id, "12");
    expect(readRegistry().list.find((p) => p.id === user.id)!.lock).toBe(locked.lock);
    setPin(user.id, null);
    expect(opens(readRegistry().list.find((p) => p.id === user.id)!, "")).toBe(true);
  });

  it("must be four digits, and survives only if well formed", () => {
    expect(["1234", "123", "12345", "12a4"].map(isPin)).toEqual([true, false, false, false]);
    const list = [{ id: "a", name: "A", color: "", lock: "<script>" }];
    expect(cleanRegistry({ current: "a", list }).list[0].lock).toBeUndefined();
  });
});
