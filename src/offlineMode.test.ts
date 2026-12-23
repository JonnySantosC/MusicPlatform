import { describe, expect, it } from "vitest";
import { translationTarget } from "./translate";
import { pickNextIndex, type Track } from "./store/player";

const song = (id: string): Track => ({ id, title: id, artist: "a", coverUrl: "", audioUrl: `/api/stream/${id}` });

const state = (extra: object) => ({
  tracks: [song("one"), song("two"), song("three")],
  currentIndex: 0,
  shuffle: false,
  smartShuffle: false,
  repeat: "off" as const,
  favorites: [],
  playCounts: {},
  blockedSongs: {},
  blockedArtists: {},
  offlineTracks: { three: {} },
  ...extra,
});

describe("Offline Only", () => {
  it("goes to the next downloaded song", () => {
    expect(pickNextIndex(state({ offlineOnly: true }) as never)).toBe(2);
    expect(pickNextIndex(state({ offlineOnly: false }) as never)).toBe(1);
  });
});

describe("lyric translation", () => {
  it("is only ever into English or Spanish", () => {
    expect(translationTarget("ko", "en")).toBe("en");
    expect(translationTarget("ko", "es")).toBe("es");
    expect(translationTarget("en", "es")).toBe("es");
    // A phone in another language gets English.
    expect(translationTarget("ja", "fr")).toBe("en");
  });

  it("offers the other one when the words are already in your language", () => {
    expect(translationTarget("en", "en")).toBe("es");
    expect(translationTarget("es", "es")).toBe("en");
  });
});
