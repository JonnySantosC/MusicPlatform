import { beforeEach, describe, expect, it } from "vitest";
import { cleanTrim, parseTime, trimJump } from "./trim";
import { usePlayerStore } from "./store/player";
import { sanitizePersisted } from "./store/sanitize";

const initial = usePlayerStore.getState();
beforeEach(() => usePlayerStore.setState(initial, true));

describe("start and stop times", () => {
  it("reads times as they are written", () => {
    expect(["1:05", "65", "1:02:03", "", "  "].map(parseTime)).toEqual([65, 65, 3723, null, null]);
    expect(["a", "1:75", "-4", "1:2:3:4"].map(parseTime)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it("keeps only times that make sense", () => {
    expect(cleanTrim(40, 200)).toEqual({ start: 40, end: 200 });
    expect(cleanTrim(40, 41)).toEqual({ start: 40 });
    expect(cleanTrim(0, null)).toBeNull();
  });

  it("jumps at the beginning and the end, but not when you go there yourself", () => {
    const trim = { start: 40, end: 200 };
    expect(trimJump(trim, 0.2, 240)).toBe(40);
    expect(trimJump(trim, 10, 240)).toBeNull();
    expect(trimJump(trim, 200.1, 240)).toBe(240);
    expect(trimJump(trim, 220, 240)).toBeNull();
    // Times for a longer copy than the one playing do nothing.
    expect(trimJump(trim, 0.2, 30)).toBeNull();
  });

  it("are saved, and removed again", () => {
    usePlayerStore.getState().setSongTrim("abc", { start: 12 });
    expect(sanitizePersisted(JSON.parse(usePlayerStore.getState().exportData())).songTrims).toEqual({ abc: { start: 12 } });
    usePlayerStore.getState().setSongTrim("abc", null);
    expect(usePlayerStore.getState().songTrims).toEqual({});
    expect(sanitizePersisted({ songTrims: { a: { start: "x", end: -3 }, b: { end: 90 } } }).songTrims).toEqual({ b: { end: 90 } });
  });
});
