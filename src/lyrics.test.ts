import { describe, expect, it } from "vitest";
import { lyricIndexAt, parseLyrics } from "./lyrics";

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
    expect(lyricIndexAt(lines, 0, 20)).toBe(-1);
    expect(lyricIndexAt(lines, 2, 20)).toBe(0);
    expect(lyricIndexAt(lines, 5.4, 20)).toBe(1);
    expect(lyricIndexAt(lines, 5, 20, -1)).toBe(0);
    expect(lyricIndexAt(lines, 5, 20, 4.5)).toBe(2);
  });

  it("spreads untimed lines over the song", () => {
    const lines = parseLyrics("a\nb\nc\nd");
    expect(lyricIndexAt(lines, 3, 100)).toBe(0);
    expect(lyricIndexAt(lines, 40, 100)).toBe(1);
    expect(lyricIndexAt(lines, 50, 100)).toBe(2);
    expect(lyricIndexAt(lines, 99, 100)).toBe(3);
    expect(lyricIndexAt(lines, 30, 0)).toBe(-1);
    expect(lyricIndexAt([], 30, 100)).toBe(-1);
  });
});
