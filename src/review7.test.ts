import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../public/sw.js?raw";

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

const song = (id: string) => ({ id, title: `Song ${id}`, artist: "Band", coverUrl: "", audioUrl: "", source: "youtube" as const, duration: 100 });

describe("asking for a playlist in words", () => {
  it("keeps a name that starts with No, and treats hip-hop as one genre", async () => {
    const { parsePrompt } = await import("./ai/prompt");
    expect(parsePrompt("songs by No Doubt").exclude).toEqual([]);
    expect(parsePrompt("songs by No Doubt").queries).toContain("no doubt songs");
    expect(parsePrompt("No Doubt").queries[0]).toContain("no doubt");
    expect(parsePrompt("hip-hop for the gym, no rap").queries.join(" ")).toContain("hip hop");
    expect(parsePrompt("chill pop without drake").exclude).toEqual(["drake"]);
  });

  it("picks the newest model by number", async () => {
    const { pickGeminiModel } = await import("./ai/generate");
    const can = (name: string) => ({ name: `models/${name}`, supportedGenerationMethods: ["generateContent"] });
    expect(pickGeminiModel([can("gemini-2.5-flash"), can("gemini-2.10-flash"), can("gemini-2.10-flash-lite")])).toBe("gemini-2.10-flash");
  });
});

describe("two windows and a changed upload", () => {
  it("adds up the plays of both windows", async () => {
    const { mergeCounts } = await import("./store/merge");
    const at = (count: number) => ({ a: { count } });
    expect(mergeCounts(at(3), at(5), at(4))).toEqual(at(6));
    expect(mergeCounts(at(3), at(3), at(4))).toEqual(at(4));
  });

  it("takes history, counts and blocks along to the new upload", async () => {
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({
      tracks: [song("old")],
      currentIndex: 0,
      playHistory: [{ id: "old", at: 1 }],
      playCounts: { old: { count: 3, track: song("old") } } as never,
      blockedSongs: { old: 1 } as never,
    });
    usePlayerStore.getState().replaceTrack("old", song("new"));
    const s = usePlayerStore.getState();
    expect(s.playHistory[0].id).toBe("new");
    expect(Object.keys(s.playCounts)).toEqual(["new"]);
    expect(Object.keys(s.blockedSongs)).toEqual(["new"]);
  });

  it("does not let pins of deleted playlists take up the room", async () => {
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({ playlists: [], pins: Array.from({ length: 20 }, (_, i) => ({ type: "playlist" as const, id: `gone${i}` })) });
    expect(usePlayerStore.getState().togglePin({ type: "artist", id: "Band" })).toBe(true);
    expect(usePlayerStore.getState().pins).toEqual([{ type: "artist", id: "Band" }]);
  });

  it("clears the length when the last song leaves the queue", async () => {
    const { usePlayerStore } = await import("./store/player");
    usePlayerStore.setState({ tracks: [song("a")], currentIndex: 0, duration: 200 });
    usePlayerStore.getState().removeFromQueue(0);
    expect(usePlayerStore.getState().duration).toBe(0);
  });
});

describe("the background animation", () => {
  it("keeps going after a frame that fails", async () => {
    const asked: ((now: number) => void)[] = [];
    vi.stubGlobal("window", { requestAnimationFrame: (fn: (now: number) => void) => asked.push(fn), cancelAnimationFrame: () => {} });
    const { UIBackgroundRender } = await import("./monkey-background/renderer/UIBackgroundRender");
    const canvas = { getContext: () => ({}), width: 1, height: 1 } as unknown as HTMLCanvasElement;
    const render = new UIBackgroundRender(canvas, () => {
      throw new Error("bad frame");
    });
    render.start();
    expect(() => asked[0](performance.now() + 100)).toThrow("bad frame");
    expect(asked).toHaveLength(2);
  });

  it("downloads a picture once for two that ask together", async () => {
    let fetched = 0;
    vi.stubGlobal("fetch", async () => {
      fetched++;
      return { ok: true, blob: async () => new Blob(["x"]) };
    });
    const { fetchImageBlobWithCache } = await import("./monkey-background/cache");
    await Promise.all([fetchImageBlobWithCache("https://example.com/a.jpg"), fetchImageBlobWithCache("https://example.com/a.jpg")]);
    expect(fetched).toBe(1);
  });
});

describe("the service worker", () => {
  it("gives the kept page when the server only answers with an error", async () => {
    const handlers: Record<string, (event: unknown) => void> = {};
    const kept = new Response("kept page");
    const cache = { match: async () => kept };
    new Function("self", "caches", "fetch", worker)(
      { location: { hostname: "phone.example", origin: "https://phone.example" }, addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) },
      { open: async () => cache },
      async () => new Response("broken", { status: 500 })
    );
    let answer: Promise<Response> | undefined;
    handlers.fetch({
      request: { method: "GET", url: "https://phone.example/", mode: "navigate" },
      respondWith: (r: Promise<Response>) => (answer = r),
    });
    expect(await (await answer!).text()).toBe("kept page");
  });
});
