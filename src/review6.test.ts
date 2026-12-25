import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlayerState } from "./store/player";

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

/** A storage that holds at most `room` characters in all. */
function small(room: number, kept: Record<string, string> = {}) {
  const data = new Map(Object.entries(kept));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    removeItem: (k: string) => void data.delete(k),
    setItem: (k: string, v: string) => {
      const others = [...data].filter(([key]) => key !== k).reduce((n, [, value]) => n + value.length, 0);
      if (others + v.length > room) throw new Error("QuotaExceededError");
      data.set(k, v);
    },
  } as unknown as Storage & { data: Map<string, string> };
}

const history = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `song${i}`, at: 1_700_000_000_000 + i }));
const likes = ["a", "b", "c"];

describe("saving when the storage is full", () => {
  it("makes room even when there is little listening history", async () => {
    const { writeSaved } = await import("./store/persist");
    const snapshot = { favorites: likes, playHistory: history(400) } as Partial<PlayerState>;
    const room = JSON.stringify(snapshot).length / 2;
    const storage = small(room);
    const saved = JSON.parse(writeSaved(snapshot, storage));
    expect(saved.favorites).toEqual(likes);
    expect(saved.playHistory.length).toBeLessThanOrEqual(100);
    expect([...storage.data.values()][0]).toBe(JSON.stringify(saved));
  });

  it("drops what is looked up again before any history", async () => {
    const { writeSaved } = await import("./store/persist");
    const snapshot = { favorites: likes, playHistory: history(40) } as Partial<PlayerState>;
    const storage = small(JSON.stringify(snapshot).length + 10, { "monkey-song-audio-2": "x".repeat(500) });
    expect(JSON.parse(writeSaved(snapshot, storage)).playHistory).toHaveLength(40);
  });

  it("never gives up likes or playlists: it says so instead", async () => {
    const { writeSaved } = await import("./store/persist");
    expect(() => writeSaved({ favorites: likes, playHistory: history(5) }, small(10))).toThrow();
  });
});

describe("a saved file that was edited by hand", () => {
  it("cannot hold endless text, or a choice that does not exist", async () => {
    const { sanitizePersisted } = await import("./store/sanitize");
    const long = "x".repeat(100_000);
    const clean = sanitizePersisted({ eqPreset: long, localFolder: long, dataSaver: "sometimes" }) as Partial<PlayerState>;
    expect(clean.eqPreset).toHaveLength(30);
    expect(clean.localFolder).toHaveLength(4096);
    expect(clean.dataSaver).toBeUndefined();
    expect((sanitizePersisted({ dataSaver: "mobile" }) as Partial<PlayerState>).dataSaver).toBe("mobile");
  });
});

describe("blocked artists", () => {
  it("are found however the name is written, and after the list changes", async () => {
    const { isBlocked } = await import("./store/blocking");
    const list = { blockedArtists: ["Muse"] };
    expect(isBlocked({ id: "1", artist: "muse - Topic" }, list)).toBe(true);
    expect(isBlocked({ id: "1", artist: "Adele" }, list)).toBe(false);
    expect(isBlocked({ id: "1", artist: "Adele" }, { blockedArtists: [...list.blockedArtists, "ADELE"] })).toBe(true);
  });
});
