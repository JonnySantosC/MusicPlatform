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

const show = { id: "9", title: "Show", author: "Host", artwork: "" };
const episode = { guid: "g 1", title: "Ep", date: null, duration: 60, description: "" };

describe("a podcast episode on the device", () => {
  it("carries its name among the downloads, the same as the computer's", async () => {
    const { episodeTrack } = await import("./discover");
    const track = episodeTrack(show, episode);
    expect(track.id).toBe("pod-9-1074rq1");
    expect(track.audioUrl).toBe("/api/discover/podcast/play?id=9&guid=g%201&as=pod-9-1074rq1");
  });

  it("is asked to be saved once, however often the button is pressed, and listed", async () => {
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (calls.push(url), new Response("{}"))));
    const { episodeTrack } = await import("./discover");
    const { downloadOffline, isSaving } = await import("./offline");
    const { usePlayerStore } = await import("./store/player");
    // An episode remembered from before addresses carried the name.
    const track = { ...episodeTrack(show, episode), audioUrl: "/api/discover/podcast/play?id=9&guid=g%201" };
    const first = downloadOffline(track);
    const second = downloadOffline(track);
    expect(isSaving(track.id)).toBe(true);
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(isSaving(track.id)).toBe(false);
    expect(calls.filter((u) => u.includes("/podcast/save"))).toEqual(["/api/discover/podcast/save?id=9&guid=g%201&as=pod-9-1074rq1"]);
    expect(calls.some((u) => u.startsWith("/api/lyrics"))).toBe(false);
    expect(usePlayerStore.getState().offlineTracks[track.id].audioUrl).toContain("&as=pod-9-1074rq1");
  });

  it("plays from the phone's own copy", async () => {
    const handlers: Record<string, (e: unknown) => void> = {};
    const kept: Record<string, unknown> = {
      "/phone/audio/pod-9-1074rq1": { headers: new Headers({ "content-type": "audio/mpeg", "x-saved": "1" }), blob: async () => new Blob(["0123456789"]) },
    };
    new Function("self", "caches", "fetch", worker)(
      { location: { hostname: "phone.example", origin: "https://phone.example" }, addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) },
      { open: async () => ({ match: async (key: string) => kept[key] }) },
      () => Promise.reject(new Error("off"))
    );
    let answer: Promise<Response> | undefined;
    handlers.fetch({
      request: { method: "GET", url: "https://phone.example/api/discover/podcast/play?id=9&guid=g%201&as=pod-9-1074rq1", mode: "no-cors", headers: new Headers({ range: "bytes=0-3" }) },
      respondWith: (value: Promise<Response>) => (answer = value),
    });
    expect(await (await answer!).text()).toBe("0123");
  });
});
