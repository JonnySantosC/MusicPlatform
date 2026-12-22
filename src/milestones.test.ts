import { describe, expect, it } from "vitest";
import { longestStreak, milestones } from "./milestones";

const day = (date: number, hour = 12) => new Date(2026, 2, date, hour).getTime();

describe("listening milestones", () => {
  it("finds the longest run of days, across a gap and a clock change", () => {
    expect(longestStreak([])).toBe(0);
    expect(longestStreak([day(1, 1), day(1, 23), day(2), day(3), day(9), day(10)])).toBe(3);
    expect(longestStreak([day(28), day(29), day(30), day(31)])).toBe(4);
  });

  it("says which step was passed and which is next", () => {
    const counts = { a: { count: 120, artist: "Band" }, b: { count: 5, artist: "Band - Topic" }, c: { count: 1, artist: "Unknown Artist" } };
    const [plays, artists, hours, streak] = milestones(counts, [day(1), day(2), day(3)], 90);
    expect(plays).toMatchObject({ value: 126, reached: 100, next: 250 });
    expect(artists).toMatchObject({ value: 1, reached: null, next: 10 });
    expect(hours).toMatchObject({ value: 1, reached: 1, next: 10 });
    expect(streak).toMatchObject({ value: 3, reached: 3, next: 7 });
  });

  it("has nothing further after the last step", () => {
    expect(milestones({ a: { count: 20000, artist: "B" } }, [], 0)[0]).toMatchObject({ reached: 10000, next: null });
  });
});
