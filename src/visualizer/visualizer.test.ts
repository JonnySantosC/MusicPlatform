import { describe, expect, it } from "vitest";
import { DEFAULT_COLORS, fromHsl, toHsl, visualizerColors, type Swatch } from "./colors";
import { followBands, judge, startMotion, startPace, step, type Motion, type Pace } from "./motion";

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
    expect(full.time).toBeGreaterThan(quiet.time);
  });

  it("ignores the music when paused or switched off, and calms down on request", () => {
    for (const options of [{ playing: false }, { react: false }, { calm: true }]) {
      const m = run(startMotion(false), 120, options);
      expect([m.bass, m.beat]).toEqual([0, 0]);
    }
    expect(run(startMotion(false), 60, { calm: true }).time).toBeLessThan(run(startMotion(false), 60).time / 3);
    expect(run(startMotion(false), 10, {}, { level: NaN, bass: 9, onset: -1 }).level).toBe(0);
  });
});

describe("even pace and slow loudness", () => {
  const frame = { dt: 1 / 60, full: true, playing: true, react: true, calm: false };
  const after = (frames: number, level: number, options: { calm?: boolean } = {}) => {
    let m = startMotion(true);
    for (let i = 0; i < frames; i++) m = step(m, { level, bass: level, onset: 0 }, { ...frame, ...options });
    return m;
  };

  it("keeps the clock steady however loud it gets, while time hurries", () => {
    expect(after(120, 1).clock).toBeCloseTo(after(120, 0).clock, 6);
    expect(after(120, 1).time).toBeGreaterThan(after(120, 0).time * 1.4);
  });

  it("lets the mood rise and fall more slowly than the level", () => {
    const rising = after(12, 1);
    expect(rising.mood).toBeGreaterThan(0);
    expect(rising.mood).toBeLessThan(rising.level * 0.6);
    let falling = after(600, 1);
    for (let i = 0; i < 30; i++) falling = step(falling, { level: 0, bass: 0, onset: 0 }, frame);
    expect(falling.mood).toBeGreaterThan(falling.level * 1.5);
  });

  it("holds the mood down for reduced motion", () => {
    expect(after(600, 1, { calm: true }).mood).toBeLessThan(0.35);
  });
});

describe("the sound in slices", () => {
  const moving = { time: 2, level: 0.6, bass: 0.5, beat: 0.2 };

  it("follows the spectrum, quickly up and gently down", () => {
    const bands = new Float32Array(16);
    const spectrum = new Array(16).fill(0).map((_, i) => (i === 3 ? 1 : 0.2));
    for (let i = 0; i < 30; i++) followBands(bands, spectrum, moving, { dt: 1 / 60, strength: 1 });
    expect(bands[3]).toBeGreaterThan(0.95);
    expect(bands[8]).toBeCloseTo(0.2, 2);
    followBands(bands, new Array(16).fill(0.2), moving, { dt: 1 / 60, strength: 1 });
    expect(bands[3]).toBeGreaterThan(0.8);
  });

  it("is made from the loudness where there is no spectrum, and is still when quiet", () => {
    const bands = new Float32Array(16);
    for (let i = 0; i < 60; i++) followBands(bands, new Array(16).fill(0), moving, { dt: 1 / 60, strength: 1 });
    expect(Math.min(...bands)).toBeGreaterThan(0.05);
    for (let i = 0; i < 240; i++) followBands(bands, [], { time: 6, level: 0, bass: 0, beat: 0 }, { dt: 1 / 60, strength: 0 });
    expect(Math.max(...bands)).toBeLessThan(0.001);
  });
});
