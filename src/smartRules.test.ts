import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Track } from "./store/player";
import type { LibrarySource } from "./store/library";
import type { SmartList, SmartRule } from "./smartRules";

beforeEach(() => {
  vi.resetModules();
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, addEventListener: () => {}, removeEventListener: () => {}, setTimeout, clearTimeout });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
});
afterEach(() => vi.unstubAllGlobals());

const DAY = 86_400_000;
const NOW = new Date("2026-06-15T12:00:00").getTime();

const song = (id: string, artist: string, title: string, duration?: number): Track => ({ id, title, artist, duration, coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube" });

const LIB: LibrarySource = {
  tracks: [],
  favorites: ["b"],
  favoriteTracks: [song("b", "Canción Club", "Beta", 200)],
  playlists: [{ id: "pl", name: "Mine", tracks: [song("a", "Kiss", "Alpha", 300), song("c", "Kiss", "Gamma"), song("d", "Other", "Delta", 100), song("pod-1-x", "Show", "Episode", 3000)] }],
  recentlyPlayed: [],
  offlineTracks: { c: song("c", "Kiss", "Gamma") },
  playCounts: { a: { count: 7, title: "Alpha", artist: "Kiss" }, b: { count: 2, title: "Beta", artist: "Canción Club" } },
  playHistory: [
    { id: "a", at: NOW - 40 * DAY },
    { id: "b", at: NOW - 2 * DAY },
  ],
};

async function ids(rules: SmartRule[], more: Partial<SmartList> = {}, now = NOW) {
  const { songsFor } = await import("./smartRules");
  return songsFor({ id: "my-1", name: "x", match: "all", order: "title", limit: 0, rules, ...more }, LIB, now).map((t) => t.id);
}

describe("songs picked by rules", () => {
  it("match on each thing asked, never a podcast episode", async () => {
    expect(await ids([])).toEqual(["a", "b", "d", "c"]);
    expect(await ids([{ field: "artist", op: "has", value: "cancion" }])).toEqual(["b"]);
    expect(await ids([{ field: "artist", op: "not", value: "kiss" }])).toEqual(["b", "d"]);
    expect(await ids([{ field: "title", op: "has", value: "ta" }])).toEqual(["b", "d"]);
    expect(await ids([{ field: "liked", op: "is", value: "" }])).toEqual(["b"]);
    expect(await ids([{ field: "downloaded", op: "is", value: "" }])).toEqual(["c"]);
    expect(await ids([{ field: "plays", op: "atLeast", value: 3 }])).toEqual(["a"]);
    expect(await ids([{ field: "plays", op: "under", value: 3 }])).toEqual(["b", "d", "c"]);
    expect(await ids([{ field: "played", op: "within", value: 30 }])).toEqual(["b"]);
    // A song never heard was not heard in the last month either.
    expect(await ids([{ field: "played", op: "notWithin", value: 30 }])).toEqual(["a", "d", "c"]);
    expect(await ids([{ field: "played", op: "never", value: "" }])).toEqual(["d", "c"]);
    // A length not known is neither.
    expect(await ids([{ field: "length", op: "longer", value: 3 }])).toEqual(["a", "b"]);
    expect(await ids([{ field: "length", op: "shorter", value: 3 }])).toEqual(["d"]);
  });

  it("want all or any of them, and skip a rule still being written", async () => {
    const rules: SmartRule[] = [{ field: "artist", op: "has", value: "kiss" }, { field: "liked", op: "is", value: "" }];
    expect(await ids(rules)).toEqual([]);
    expect(await ids(rules, { match: "any" })).toEqual(["a", "b", "c"]);
    expect(await ids([{ field: "artist", op: "has", value: "  " }, { field: "plays", op: "atLeast", value: "" }])).toEqual(["a", "b", "d", "c"]);
  });

  it("come in the chosen order, up to the chosen number", async () => {
    expect(await ids([], { order: "most" })).toEqual(["a", "b", "d", "c"]);
    expect(await ids([], { order: "least", limit: 2 })).toEqual(["d", "c"]);
    expect(await ids([], { order: "recent" })).toEqual(["b", "a", "d", "c"]);
    expect(await ids([], { order: "artist" })).toEqual(["b", "a", "c", "d"]);
    const today = await ids([], { order: "shuffle" });
    expect(await ids([], { order: "shuffle" }, NOW + 60_000)).toEqual(today);
    const days = new Set<string>();
    for (let i = 0; i < 12; i++) days.add((await ids([], { order: "shuffle" }, NOW + i * DAY)).join());
    expect(days.size).toBeGreaterThan(1);
  });

  it("leave out what is blocked", async () => {
    const { songsFor, newSmartList } = await import("./smartRules");
    expect(songsFor({ ...newSmartList(), order: "title" }, LIB, NOW, (t) => t.artist !== "Kiss").map((t) => t.id)).toEqual(["b", "d"]);
  });

  it("are said in words", async () => {
    const { describeRules, newSmartList } = await import("./smartRules");
    const list = newSmartList();
    expect(list.id).toMatch(/^my-/);
    expect(describeRules(list)).toBe("Every song");
    expect(describeRules({ ...list, rules: [{ field: "artist", op: "has", value: "Kiss" }, { field: "plays", op: "atLeast", value: 1 }] })).toBe("Artist has “Kiss” · Played 1 time or more");
    expect(describeRules({ ...list, match: "any", rules: [{ field: "liked", op: "is", value: "" }, { field: "played", op: "never", value: "" }] })).toBe("Liked songs or Never played");
  });
});

describe("the listener's own lists", () => {
  it("are saved, changed, removed and checked when read back", async () => {
    const { usePlayerStore } = await import("./store/player");
    const { sanitizePersisted } = await import("./store/sanitize");
    const { newSmartList } = await import("./smartRules");
    const list = { ...newSmartList(), name: "Rock" };
    usePlayerStore.getState().saveSmartList(list);
    usePlayerStore.getState().saveSmartList({ ...list, name: "Harder rock" });
    expect(usePlayerStore.getState().smartLists.map((l) => l.name)).toEqual(["Harder rock"]);
    const backup = usePlayerStore.getState().exportData();
    expect(sanitizePersisted(JSON.parse(backup)).smartLists).toEqual([{ ...list, name: "Harder rock" }]);
    usePlayerStore.getState().removeSmartList(list.id);
    expect(usePlayerStore.getState().smartLists).toEqual([]);
    expect(usePlayerStore.getState().importData(backup)).toBe(true);
    expect(usePlayerStore.getState().smartLists).toHaveLength(1);

    const read = sanitizePersisted({
      smartLists: [
        { id: "my-a", name: "A", match: "sometimes", order: "sideways", limit: 7, rules: [{ field: "plays", op: "atLeast", value: -4 }, { field: "mood", op: "is", value: 1 }, { field: "artist", op: "atLeast", value: "x" }] },
        { id: "other", name: "Not ours", rules: [] },
        "junk",
      ],
    }).smartLists;
    expect(read).toEqual([{ id: "my-a", name: "A", match: "all", order: "most", limit: 50, rules: [{ field: "plays", op: "atLeast", value: 0 }] }]);
  });
});
