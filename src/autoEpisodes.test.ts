import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Feed } from "./dailyDrive";

beforeEach(() => {
  vi.resetModules();
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  vi.stubGlobal("localStorage", storage);
  // The timers are looked up when called, so faked ones are the ones used.
  const timers = Object.fromEntries(
    (["setTimeout", "clearTimeout", "setInterval", "clearInterval"] as const).map((n) => [n, (...args: unknown[]) => (globalThis[n] as (...a: unknown[]) => unknown)(...args)])
  );
  vi.stubGlobal("window", { localStorage: storage, addEventListener: () => {}, removeEventListener: () => {}, ...timers });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
  vi.stubGlobal("navigator", { onLine: true, languages: ["en"] });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const show = { id: "9", title: "Show", author: "Host", artwork: "" };
const ep = (guid: string, day: number) => ({ guid, title: guid, date: `2026-06-${String(day).padStart(2, "0")}T00:00:00Z`, duration: 100, description: "" });
const FEED: Feed = { show, episodes: [ep("old", 1), ep("e5", 20), ep("e3", 10), ep("e4", 15), ep("e2", 5)] };

async function named() {
  const { episodeTrack } = await import("./discover");
  return (guid: string) => episodeTrack(show, ep(guid, 1)).id;
}

describe("what a show set to download itself keeps", () => {
  it("is the newest three not heard to the end", async () => {
    const { plan } = await import("./autoEpisodes");
    const id = await named();
    const { save, remove } = plan([FEED], { offlineTracks: {}, autoSaved: [], notKept: [] }, { [id("e5")]: -1 });
    expect(save.map((t) => t.title)).toEqual(["e4", "e3", "e2"]);
    expect(remove).toEqual([]);
  });

  it("clears only its own: finished, or passed over before it was begun", async () => {
    const { plan } = await import("./autoEpisodes");
    const id = await named();
    const saved = { [id("e5")]: 1, [id("e4")]: 1, [id("e2")]: 1, [id("old")]: 1 };
    const have = { offlineTracks: saved, autoSaved: [id("e5"), id("e4"), id("e2"), id("old"), "pod-77-x"], notKept: [id("e3")] };
    const { save, remove } = plan([FEED], have, { [id("e4")]: -1, [id("old")]: 50 });
    // e3 was removed by hand; e2 is now among the newest three.
    expect(save).toEqual([]);
    expect(remove).toEqual([id("e4")]);
    // e2 is passed over once three newer ones exist; old is half heard and stays.
    const later = plan([{ show, episodes: [...FEED.episodes, ep("e6", 25)] }], { ...have, notKept: [] }, { [id("old")]: 50 });
    expect(later.save.map((t) => t.title)).toEqual(["e6"]);
    expect(later.remove).toEqual([id("e2")]);
    // Never the one playing.
    expect(plan([FEED], have, { [id("e4")]: -1 }, id("e4")).remove).toEqual([id("old")]);
  });

  it("downloads, remembers and clears as feeds change", async () => {
    vi.useFakeTimers();
    let episodes = FEED.episodes;
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      if (url.startsWith("/api/discover/podcast?")) return new Response(JSON.stringify({ ...show, episodes }));
      return new Response(JSON.stringify({ ok: true }));
    }));
    const { usePlayerStore } = await import("./store/player");
    const { startAutoEpisodes } = await import("./autoEpisodes");
    const id = await named();
    usePlayerStore.getState().toggleFollow(show);
    const stop = startAutoEpisodes();
    usePlayerStore.getState().toggleAutoEpisodes("9");
    await vi.advanceTimersByTimeAsync(100);
    expect(Object.keys(usePlayerStore.getState().offlineTracks).sort()).toEqual([id("e5"), id("e4"), id("e3")].sort());
    expect(usePlayerStore.getState().autoSaved).toHaveLength(3);
    expect(asked.filter((u) => u.startsWith("/api/discover/podcast/save?"))).toHaveLength(3);

    episodes = [...episodes, ep("e6", 25)];
    await vi.advanceTimersByTimeAsync(3 * 60 * 60 * 1000 + 100);
    expect(Object.keys(usePlayerStore.getState().offlineTracks).sort()).toEqual([id("e6"), id("e5"), id("e4")].sort());
    expect(asked).toContain(`/api/offline/delete/${id("e3")}`);

    // Unfollowing switches it off; what is saved stays.
    usePlayerStore.getState().toggleFollow(show);
    expect([usePlayerStore.getState().autoEpisodes, usePlayerStore.getState().autoSaved]).toEqual([[], []]);
    expect(Object.keys(usePlayerStore.getState().offlineTracks)).toHaveLength(3);
    stop();
  });

  it("is checked when read back, and off again after deleting all downloads", async () => {
    const { sanitizePersisted } = await import("./store/sanitize");
    expect(sanitizePersisted({ autoEpisodes: ["9", "9", 3], autoSaved: ["pod-9-a", "abc", null] })).toMatchObject({ autoEpisodes: ["9"], autoSaved: ["pod-9-a"] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }))));
    const { usePlayerStore } = await import("./store/player");
    const { deleteAllDownloads } = await import("./storageActions");
    usePlayerStore.setState({ autoEpisodes: ["9"], autoSaved: ["pod-9-a"] });
    await deleteAllDownloads();
    expect([usePlayerStore.getState().autoEpisodes, usePlayerStore.getState().autoSaved]).toEqual([[], []]);
  });
});
