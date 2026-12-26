import { describe, expect, it } from "vitest";
import { sungFor, wordsLit } from "./lyricWords";

const lines = [
  { time: 10, text: "one two three" },
  { time: 12, text: "a short line" },
  { time: 60, text: "the last line" },
];

describe("lyrics lit word by word", () => {
  it("gives a line the time up to the next, but no more than it takes to sing", () => {
    expect(sungFor(lines, 0)).toBe(2);
    expect(sungFor(lines, 1)).toBeCloseTo(1.5 + 10 * 0.18);
    expect(sungFor(lines, 2)).toBeCloseTo(1.5 + 11 * 0.18);
  });

  it("lights the first word at once, and every word before the line ends", () => {
    const words = ["one", "two", "three"];
    expect(wordsLit(words, 0, 2)).toBe(1);
    expect(wordsLit(words, 0.6, 2)).toBe(2);
    expect(wordsLit(words, 1.1, 2)).toBe(3);
    expect(wordsLit(words, 5, 2)).toBe(3);
  });
});
