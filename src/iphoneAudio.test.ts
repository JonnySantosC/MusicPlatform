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

/** Does the service worker take this request over, or leave it to the phone? */
function takesOver(path: string) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const cache = { match: async () => undefined };
  new Function("self", "caches", "fetch", worker)(
    { location: { hostname: "phone.example", origin: "https://phone.example" }, addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) },
    { open: async () => cache },
    async () => new Response("ok")
  );
  let taken = false;
  handlers.fetch({
    request: { method: "GET", url: `https://phone.example${path}`, mode: "no-cors", headers: new Headers() },
    respondWith: () => (taken = true),
  });
  return taken;
}

describe("a song on its way to an iPhone", () => {
  it("is left alone by the service worker when no copy is kept", () => {
    expect(takesOver("/api/stream/abc?format=m4a&live=1")).toBe(false);
    expect(takesOver("/api/discover/book/play?as=book-1&live=1")).toBe(false);
    // Unknown, or kept: the worker answers as before.
    expect(takesOver("/api/stream/abc?format=m4a")).toBe(true);
    expect(takesOver("/api/discover/book/play?as=book-1")).toBe(true);
  });

  it("is only marked once it is sure the song is not on the device", async () => {
    const { setLacksCheck } = await import("./computerAway");
    const { straightThrough } = await import("./store/player");
    // Nothing read yet: no mark.
    expect(straightThrough("/api/stream/abc?format=m4a")).toBe("/api/stream/abc?format=m4a");
    setLacksCheck((id) => id !== "kept");
    expect(straightThrough("/api/stream/abc")).toBe("/api/stream/abc?live=1");
    expect(straightThrough("/api/stream/abc?format=m4a")).toBe("/api/stream/abc?format=m4a&live=1");
    expect(straightThrough("/api/stream/kept?format=m4a")).toBe("/api/stream/kept?format=m4a");
    // A video played as its song: kept under the video's name, or the song's.
    expect(straightThrough("/api/stream/abc?as=kept")).toBe("/api/stream/abc?as=kept");
    expect(straightThrough("/api/discover/book/play?as=abc")).toBe("/api/discover/book/play?as=abc&live=1");
    expect(straightThrough("/api/stream/cleanup")).toBe("/api/stream/cleanup");
    expect(straightThrough("https://radio.example/live.mp3")).toBe("https://radio.example/live.mp3");
  });
});
