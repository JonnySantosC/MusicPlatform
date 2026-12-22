import { describe, expect, it } from "vitest";
import { lyricIndexAt, offsetFor, parseLyrics } from "./lyrics";

const timed = parseLyrics("[ar:Band]\n[00:05.50]second\n[00:01.00]first\n[00:09]third");

describe("lyrics", () => {
  it("reads timed lines in order", () => {
    expect(timed.filter((l) => l.time !== null)).toEqual([
      { time: 1, text: "first" },
      { time: 5.5, text: "second" },
      { time: 9, text: "third" },
    ]);
  });

  it("follows the song and the listener's timing adjustment", () => {
    const lines = timed.filter((l) => l.time !== null);
    expect(lyricIndexAt(lines, 0)).toBe(-1);
    expect(lyricIndexAt(lines, 2)).toBe(0);
    expect(lyricIndexAt(lines, 5.4)).toBe(1);
    expect(lyricIndexAt(lines, 5, -1)).toBe(0);
    expect(lyricIndexAt(lines, 5, 4.5)).toBe(2);
  });

  it("never guesses which line is being sung when there is no timing", () => {
    expect(lyricIndexAt(parseLyrics("a\nb\nc\nd"), 50)).toBe(-1);
    expect(lyricIndexAt([], 30)).toBe(-1);
  });

  it("lines a tapped line up with what is playing", () => {
    // A music video with a 30 second story before the song.
    const offset = offsetFor(10, 40.3);
    expect(offset).toBeCloseTo(-30.15, 0);
    expect(lyricIndexAt(parseLyrics("[00:10.00]now\n[00:20.00]later"), 40.3, offset)).toBe(0);
    expect(offsetFor(10, 10.15)).toBe(0.1);
  });
});
