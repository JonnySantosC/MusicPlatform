import { describe, expect, it } from "vitest";
import { Flock, MOST_BUBBLES } from "./scenes/bubbles";

/** How many are up after some seconds of the same sound, on a wide screen. */
function after(seconds: number, level: number, beat = false, flock = new Flock()) {
  for (let i = 0; i < seconds * 60; i++) flock.step(1 / 60, { level, bass: level, beat: beat && i % 30 === 0 ? 1 : 0 }, 1.6);
  return flock;
}

describe("the bubbles", () => {
  it("sends up only a few in the quiet, and many of every size when the music is strong", () => {
    const quiet = after(20, 0).list;
    const loud = after(20, 0.8, true).list;
    expect(quiet.length).toBeGreaterThan(4);
    expect(quiet.length).toBeLessThan(20);
    expect(loud.length).toBeGreaterThan(quiet.length * 3);
    expect(Math.max(...loud.map((b) => b.r))).toBeGreaterThan(0.085);
    expect(Math.min(...loud.map((b) => b.r))).toBeLessThan(0.04);
  });

  it("moves them all upwards", () => {
    const flock = after(2, 0.5);
    const first = flock.list[0];
    const from = first.y;
    after(1, 0.5, false, flock);
    expect(first.y).toBeGreaterThan(from + 0.05);
  });

  it("comes in several colours", () => {
    const led = after(12, 0.6).list.map((b) => Math.round(b.hue * 5) % 5);
    expect(new Set(led).size).toBeGreaterThanOrEqual(4);
  });

  it("calms down again, and never holds more than it can draw", () => {
    const flock = after(20, 1, true);
    expect(flock.list.length).toBeLessThanOrEqual(MOST_BUBBLES);
    const many = flock.list.length;
    expect(after(25, 0, false, flock).list.length).toBeLessThan(many / 3);
  });
});
