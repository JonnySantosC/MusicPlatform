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

const song = (id: string, duration = 200) => ({ id, title: `Song ${id}`, artist: "Band", coverUrl: "", audioUrl: `/api/stream/${id}`, source: "youtube" as const, duration });

/** The service worker on a phone, with these kept and this answering from the computer. */
function phoneWorker(kept: Record<string, unknown>, network: () => Promise<Response>) {
  const handlers: Record<string, (e: unknown) => void> = {};
  const cache = { match: async (key: string) => kept[key] };
  new Function("self", "caches", "fetch", worker)(
    { location: { hostname: "phone.example", origin: "https://phone.example" }, addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn) },
    { open: async () => cache },
    network
  );
  return (path: string, range?: string) => {
    let answer: Promise<Response> | undefined;
    handlers.fetch({
      request: { method: "GET", url: `https://phone.example${path}`, mode: "no-cors", headers: new Headers(range ? { range } : {}) },
      respondWith: (value: Promise<Response>) => (answer = value),
    });
    return answer!;
  };
}

/** A kept song that counts how often it is read from storage. */
function copy(text: string, saved: string) {
  const made = { reads: 0, headers: new Headers({ "content-type": "audio/mp4", "x-saved": saved }), blob: async () => ((made.reads += 1), new Blob([text])) };
  return made;
}

describe("a song kept on the phone", () => {
  it("is read once, however often the player jumps about in it", async () => {
    const kept: Record<string, ReturnType<typeof copy>> = { "/phone/audio/abc": copy("0123456789", "1") };
    const ask = phoneWorker(kept, () => Promise.reject(new Error("off")));
    expect(await (await ask("/api/stream/abc", "bytes=0-1")).text()).toBe("01");
    expect(await (await ask("/api/stream/abc", "bytes=4-6")).text()).toBe("456");
    expect(await (await ask("/api/stream/abc", "bytes=-2")).text()).toBe("89");
    expect(kept["/phone/audio/abc"].reads).toBe(1);
    // A copy taken again is read again.
    kept["/phone/audio/abc"] = copy("abcdefghij", "2");
    expect(await (await ask("/api/stream/abc", "bytes=0-2")).text()).toBe("abc");
    // Another song does not get the last one's bytes.
    kept["/phone/audio/def"] = copy("zyxw", "2");
    expect(await (await ask("/api/stream/def", "bytes=0-1")).text()).toBe("zy");
  });

  it("answers plainly for words that are neither kept nor reachable", async () => {
    const ask = phoneWorker({}, () => Promise.reject(new Error("off")));
    expect((await ask("/api/lyrics?title=a&artist=b")).status).toBe(504);
    expect((await ask("/api/lyrics/captions?id=abc")).status).toBe(504);
  });
});

describe("another copy taking a lost song's place", () => {
  it("keeps the trim and the lyric timing only for the same recording", async () => {
    const { usePlayerStore } = await import("./store/player");
    const start = () =>
      usePlayerStore.setState({ tracks: [song("old")], currentIndex: 0, songTrims: { old: { start: 12, end: 180 } }, lyricOffsets: { old: 1.5 } });

    start();
    usePlayerStore.getState().replaceTrack("old", song("same", 201));
    expect(usePlayerStore.getState().songTrims).toEqual({ same: { start: 12, end: 180 } });
    expect(usePlayerStore.getState().lyricOffsets).toEqual({ same: 1.5 });

    start();
    usePlayerStore.getState().replaceTrack("old", song("video", 243));
    expect(usePlayerStore.getState().songTrims).toEqual({ old: { start: 12, end: 180 } });
    expect(usePlayerStore.getState().lyricOffsets).toEqual({ old: 1.5 });
  });
});
