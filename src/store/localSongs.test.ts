import { beforeEach, describe, expect, it } from "vitest";
import { usePlayerStore, type Track } from "./player";
import { knownTracks, smartPlaylists } from "./library";
import { sanitizePersisted } from "./sanitize";

const song = (id: string, source: Track["source"] = "local"): Track => ({ id, title: id, artist: "A", coverUrl: "", audioUrl: `/api/local/stream?path=${id}`, source });
const initial = usePlayerStore.getState();
const store = () => usePlayerStore.getState();
const kept = () => store().localTracks.map((t) => t.id);

beforeEach(() => usePlayerStore.setState(initial, true));

describe("scanned music", () => {
  it("stays listed whatever is queued, until it is forgotten", () => {
    store().addLocalTracks([song("local-1"), song("local-2")]);
    store().replaceQueueAndPlay([song("abcdefghijk", "youtube")], 0);
    expect(kept()).toEqual(["local-1", "local-2"]);
    expect(knownTracks(store()).has("local-2")).toBe(true);
    store().clearQueue();
    expect(kept()).toEqual(["local-1", "local-2"]);
    store().forgetLocalTracks();
    expect(kept()).toEqual([]);
  });

  it("takes new details when scanned again, without doubling", () => {
    store().addLocalTracks([song("local-1"), song("local-2")]);
    store().addLocalTracks([{ ...song("local-1"), title: "Renamed" }, song("local-3")]);
    expect(kept()).toEqual(["local-1", "local-2", "local-3"]);
    expect(store().localTracks[0].title).toBe("Renamed");
  });

  it("is saved, and an old backup leaves the list alone", () => {
    store().addLocalTracks([song("local-1")]);
    expect(sanitizePersisted(JSON.parse(store().exportData())).localTracks).toHaveLength(1);
    expect(store().importData(JSON.stringify({ favorites: [] }))).toBe(true);
    expect(kept()).toEqual(["local-1"]);
  });
});

describe("smart playlists", () => {
  it("leave out what is blocked and fill up with the next", () => {
    const liked = ["a", "b"].map((id) => song(id, "youtube"));
    const library = { ...initial, favorites: ["a", "b"], favoriteTracks: liked, recentlyPlayed: [] };
    const lists = smartPlaylists(library, Date.now(), (t) => t.id !== "b");
    expect(lists.find((l) => l.id === "recently-liked")?.tracks.map((t) => t.id)).toEqual(["a"]);
  });
});
