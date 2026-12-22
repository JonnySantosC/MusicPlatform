import { describe, expect, it } from "vitest";
import { DEFAULT_COLORS, fromHsl, toHsl, visualizerColors, type Swatch } from "./colors";
import { judge, startMotion, startPace, step, type Motion, type Pace } from "./motion";

const swatch = (r: number, g: number, b: number, population = 100): Swatch => ({ rgb: [r, g, b], population });
const hue = (c: [number, number, number]) => toHsl(c)[0];

describe("colours from the cover", () => {
  it("uses gold without a picture", () => {
    expect(visualizerColors(null)).toBe(DEFAULT_COLORS);
    expect(visualizerColors([])).toBe(DEFAULT_COLORS);
  });

  it("takes the strong colour, not the biggest dark area", () => {
    const [main, second] = visualizerColors([swatch(8, 8, 10, 5000), swatch(200, 20, 110, 900), swatch(20, 180, 170, 500)]);
    expect(Math.abs(hue(main) - 330)).toBeLessThan(8);
    expect(Math.abs(hue(second) - 176)).toBeLessThan(8);
    // Bright enough to glow on black.
    expect(toHsl(main)[2]).toBeCloseTo(0.6, 2);
  });

  it("stays near the only colour there is, and is silver for black and white", () => {
    const [main, second] = visualizerColors([swatch(30, 60, 200)]);
    expect(Math.abs(hue(second) - hue(main))).toBeCloseTo(22, 0);
    const [grey] = visualizerColors([swatch(128, 128, 128), swatch(240, 240, 240)]);
    expect(toHsl(grey)[1]).toBeLessThan(0.2);
  });

  it("converts to HSL and back", () => {
    const back = fromHsl(...toHsl([0.2, 0.7, 0.4]));
    [0.2, 0.7, 0.4].forEach((v, i) => expect(back[i]).toBeCloseTo(v, 5));
  });
});

describe("keeping up", () => {
  const run = (gap: number, seconds: number, interval = 1000 / 30) => {
    let pace: Pace = startPace();
    for (let t = 0; t < seconds * 1000; t += gap) {
      const verdict = judge(pace, gap, interval);
      pace = verdict.pace;
      if (verdict.giveUp) return { quality: pace.quality, gaveUpAfter: t };
    }
    return { quality: pace.quality, gaveUpAfter: null };
  };

  it("leaves a capable device, or one saving battery, alone", () => {
    expect(run(17, 30, 1000 / 60)).toEqual({ quality: 1, gaveUpAfter: null });
    expect(run(34, 30, 1000 / 60)).toEqual({ quality: 1, gaveUpAfter: null });
  });

  it("draws fewer pixels on a slower device", () => {
    const slow = run(60, 30);
    expect(slow.quality).toBeCloseTo(0.4);
    expect(slow.gaveUpAfter).toBeNull();
  });

  it("gives up on one that crawls, quickly on a very slow one", () => {
    expect(run(120, 60).gaveUpAfter).toBeLessThan(12000);
    expect(run(900, 60).gaveUpAfter).toBeLessThan(8000);
  });
});

describe("movement", () => {
  const loud = { level: 0.8, bass: 0.9, onset: 1 };
  const run = (m: Motion, frames: number, options: Partial<Parameters<typeof step>[2]> = {}, audio = loud) => {
    for (let i = 0; i < frames; i++) {
      m = step(m, audio, { dt: 1 / 60, full: false, playing: true, react: true, calm: false, ...options });
    }
    return m;
  };

  it("eases into full screen in about a second", () => {
    const half = run(startMotion(false), 15, { full: true });
    expect(half.full).toBeGreaterThan(0.3);
    expect(half.full).toBeLessThan(0.7);
    expect(run(half, 180, { full: true }).full).toBe(1);
  });

  it("reacts to the music, more in full screen", () => {
    const quiet = run(startMotion(false), 120);
    const full = run(startMotion(true), 120, { full: true });
    expect(quiet.bass).toBeGreaterThan(0.2);
    expect(full.bass).toBeGreaterThan(quiet.bass * 1.5);
    expect(full.flow).toBeGreaterThan(quiet.flow);
  });

  it("ignores the music when paused or switched off, and calms down on request", () => {
    for (const options of [{ playing: false }, { react: false }, { calm: true }]) {
      const m = run(startMotion(false), 120, options);
      expect([m.bass, m.beat]).toEqual([0, 0]);
    }
    expect(run(startMotion(false), 60, { calm: true }).flow).toBeLessThan(run(startMotion(false), 60).flow / 3);
    expect(run(startMotion(false), 10, {}, { level: NaN, bass: 9, onset: -1 }).level).toBe(0);
  });
});
