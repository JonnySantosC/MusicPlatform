import { describe, expect, it } from "vitest";
import { loudness, watchEnding } from "./silence";

/** Plays through the positions and returns where it would move on. */
function skipAt(rmsAt: (t: number) => number, duration: number, from = 0) {
  let since: number | null = null;
  for (let t = from; t < duration; t += 0.25) {
    const ending = watchEnding(since, rmsAt(t), t, duration);
    since = ending.since;
    if (ending.skip) return t;
  }
  return null;
}

describe("silent endings", () => {
  it("moves on shortly after the sound stops", () => {
    const at = skipAt((t) => (t < 185 ? 0.2 : 0), 200);
    expect(at).toBeGreaterThanOrEqual(186.5);
    expect(at).toBeLessThan(187);
  });

  it("leaves quiet passages earlier in the song alone", () => {
    expect(skipAt((t) => (t > 60 && t < 90 ? 0 : 0.2), 200)).toBeNull();
  });

  it("waits out a short pause near the end", () => {
    expect(skipAt((t) => (t > 188 && t < 189 ? 0 : 0.2), 200)).toBeNull();
  });

  it("keeps quiet but audible music playing", () => {
    expect(skipAt(() => 0.01, 200)).toBeNull();
  });

  it("does not cut short clips or unknown lengths", () => {
    expect(skipAt(() => 0, 30)).toBeNull();
    expect(watchEnding(null, 0, 5, Number.NaN).skip).toBe(false);
  });

  it("starts counting again after seeking back", () => {
    expect(watchEnding(190, 0, 184, 200)).toEqual({ since: 184, skip: false });
  });

  it("measures loudness", () => {
    expect(loudness(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5);
    expect(loudness(new Float32Array(8))).toBe(0);
  });
});
