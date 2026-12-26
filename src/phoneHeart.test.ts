import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sent: Record<string, unknown>[] = [];

beforeEach(() => {
  vi.resetModules();
  sent.length = 0;
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
  const phone = { updateNowPlaying: (json: string) => void sent.push(JSON.parse(json)), log: () => {} };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("window", { localStorage: storage, MonkeyAndroid: phone, addEventListener: () => {}, removeEventListener: () => {}, setTimeout, clearTimeout });
  vi.stubGlobal("document", { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: "visible" });
  // The player elements the engine makes: silent ones.
  vi.stubGlobal("Audio", class { addEventListener() {} removeEventListener() {} pause() {} load() {} play() { return Promise.resolve(); } removeAttribute() {} getAttribute() { return ""; } });
});
afterEach(() => vi.unstubAllGlobals());

const song = (id: string, source: "youtube" | "podcast" = "youtube") => ({ id, title: `Song ${id}`, artist: "Band", coverUrl: "", audioUrl: `/api/stream/${id}`, source, duration: 200 });

describe("the heart on Android's lock screen", () => {
  it("shows what is liked and likes what is playing", async () => {
    const { usePlayerStore } = await import("./store/player");
    const { handleMedia, startAndroidBridge } = await import("./android");
    usePlayerStore.setState({ tracks: [song("a")], currentIndex: 0, favorites: [], favoriteTracks: [] });
    const stop = startAndroidBridge();
    handleMedia("like");
    expect(usePlayerStore.getState().favorites).toEqual(["a"]);
    expect(sent.at(-1)).toMatchObject({ likable: true, liked: true });
    handleMedia("like");
    expect(usePlayerStore.getState().favorites).toEqual([]);
    expect(sent.at(-1)).toMatchObject({ likable: true, liked: false });
    // A podcast episode has its own buttons there instead.
    usePlayerStore.setState({ tracks: [song("p", "podcast")] });
    expect(sent.at(-1)).toMatchObject({ likable: false, spoken: true });
    stop();
  });
});

describe("the tick under the finger", () => {
  it("is asked for where there is one, and harmless where there is not", async () => {
    const { tick } = await import("./utils/haptic");
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    tick();
    expect(vibrate).toHaveBeenCalledWith(10);
    vi.stubGlobal("navigator", {});
    expect(() => tick()).not.toThrow();
  });
});
