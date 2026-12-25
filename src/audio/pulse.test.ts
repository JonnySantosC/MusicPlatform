import { describe, expect, it } from "vitest";
import { measure, Pulse, SHAPE_FPS, shapeAt, shapeGently, shapeOf } from "./pulse";

const RATE = 8000;

/** A quiet high hum, with a loud low thump every half second. */
function beats(seconds: number, loudness = 1) {
  const out = new Float32Array(seconds * RATE);
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE;
    const thump = t % 0.5 < 0.12 ? 0.8 * Math.sin(2 * Math.PI * 60 * t) : 0;
    out[i] = loudness * (thump + 0.05 * Math.sin(2 * Math.PI * 1500 * t));
  }
  return out;
}

const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

function onThePulse(loudness: number) {
  const shape = shapeOf([beats(8, loudness)], RATE);
  const loud: number[] = [];
  const quiet: number[] = [];
  let hits = 0;
  let was = 0;
  for (let t = 2; t < 8; t += 1 / SHAPE_FPS) {
    const heard = shapeAt(shape, t);
    const into = t % 0.5;
    if (into > 0.02 && into < 0.1) loud.push(heard.level);
    if (into > 0.2 && into < 0.45) quiet.push(heard.level);
    if (heard.onset > was + 0.2) hits++;
    was = heard.onset;
  }
  return { loud: mean(loud), quiet: mean(quiet), hits };
}

describe("what the background moves to", () => {
  it("tells the thumps from the gaps and marks each beat once", () => {
    const { loud, quiet, hits } = onThePulse(1);
    expect(loud).toBeGreaterThan(0.8);
    expect(quiet).toBeLessThan(0.2);
    // Twelve beats in six seconds.
    expect(hits).toBeGreaterThanOrEqual(11);
    expect(hits).toBeLessThanOrEqual(13);
  });

  it("moves as much for a quiet recording as for a loud one", () => {
    const soft = onThePulse(0.15);
    const loud = onThePulse(1);
    expect(Math.abs(soft.loud - loud.loud)).toBeLessThan(0.1);
    expect(Math.abs(soft.quiet - loud.quiet)).toBeLessThan(0.1);
    expect(soft.loud - soft.quiet).toBeGreaterThan(0.5);
    expect(soft.hits).toBeGreaterThanOrEqual(11);
  });

  it("stays still in silence and past the end", () => {
    const pulse = new Pulse();
    expect(pulse.next(0, 0, 0.02)).toEqual({ level: 0, bass: 0, onset: 0 });
    expect(shapeAt(shapeOf([beats(1)], RATE), 5)).toEqual({ level: 0, bass: 0, onset: 0 });
    expect(shapeAt(shapeOf([beats(1)], RATE), NaN).level).toBe(0);
  });

  it("measures the low end apart from the rest", () => {
    const high = Float32Array.from({ length: 2048 }, (_, i) => Math.sin((2 * Math.PI * 3000 * i) / RATE));
    const low = Float32Array.from({ length: 2048 }, (_, i) => Math.sin((2 * Math.PI * 50 * i) / RATE));
    expect(measure(high, RATE)[1]).toBeLessThan(0.1);
    expect(measure(low, RATE)[1]).toBeGreaterThan(0.5);
  });
});

describe("measuring a long song", () => {
  it("comes to the same answer a piece at a time, and can be given up", async () => {
    const song = new Float32Array(8000 * 100).map((_, i) => Math.sin(i / 9) * (i % 4000 < 800 ? 0.8 : 0.1));
    expect(await shapeGently([song], 8000)).toEqual(shapeOf([song], 8000));
    const gone = new AbortController();
    gone.abort();
    expect(await shapeGently([song], 8000, gone.signal)).toBeNull();
  });
});
