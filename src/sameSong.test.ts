import { describe, expect, it } from "vitest";
import { forMix, sameSong, uniqueSongs } from "./sameSong";
import type { Track } from "./store/player";

const song = (id: string, title: string, artist: string, duration = 200): Track =>
  ({ id, title, artist, duration, coverUrl: "", audioUrl: "", source: "youtube" }) as Track;

describe("one song, many uploads", () => {
  // As a queue really filled up.
  const queue = [
    song("1", "Drake - Not You Too (Audio) ft. Chris Brown", "Drake"),
    song("2", "Not You Too", "Drake"),
    song("3", "Not You Too 8D Audio - Drake", "vrc"),
    song("4", "[CLEAN] Drake - Not You Too", "Link - Edits"),
    song("5", "Chris Brown - No Guidance (Official Video) ft. Drake", "Chris Brown"),
    song("6", "Drake - Not You Too (Ft. Chris Brown) 639 Hz", "Ricco's Manifest Station"),
    song("7", "Passionfruit", "Drake"),
    song("8", "Don’t Matter To Me", "Drake"),
    song("9", "Passionfruit", "Drake - Topic"),
    song("10", "Drake - Trust Issues", "Drake"),
    song("11", "Nonstop", "Drake"),
  ];

  it("keeps each song once, the first found", () => {
    expect(uniqueSongs(queue).map((t) => t.id)).toEqual(["1", "5", "7", "8", "10", "11"]);
  });

  it("leaves out what is already there", () => {
    expect(uniqueSongs(queue, [song("x", "Passionfruit (Lyrics)", "Drake")]).map((t) => t.id)).toEqual(["1", "5", "8", "10", "11"]);
  });

  it("does not mistake different songs for one", () => {
    expect(sameSong(song("a", "Hello", "Adele"), song("b", "Hello", "Lionel Richie"))).toBe(false);
    expect(sameSong(song("a", "Drake - Intro", "Mixes"), song("b", "Drake - Outro", "Mixes"))).toBe(false);
    expect(sameSong(song("a", "Video Killed the Radio Star", "The Buggles"), song("b", "Radio Star", "The Buggles"))).toBe(false);
    expect(sameSong(song("a", "Rise to It", "KISS"), song("b", "KISS - Rise To It (Official Music Video)", "KissVEVO"))).toBe(true);
  });

  it("keeps beats and hour-long uploads out of a mix", () => {
    const found = [song("a", "old drake + chris brown type beat", "Sx"), song("b", "Best of Drake - 2 Hours", "Mixer", 7200), song("c", "Passionfruit", "Drake")];
    expect(forMix(found).map((t) => t.id)).toEqual(["c"]);
    expect(forMix([found[0]]).map((t) => t.id)).toEqual(["a"]);
  });
});
