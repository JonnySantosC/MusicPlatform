// What the background moves to: how loud the song is, how much bass, and when
// a beat lands. Each is measured against the song itself, so a quiet recording
// pulses as clearly as a loud one.

export interface Hit {
  level: number;
  bass: number;
  onset: number;
}

const BASS_HZ = 160;

/** Loudness of all of it, and of the low end, in one short stretch of samples. */
export function measure(samples: ArrayLike<number>, rate: number, from = 0, to = samples.length): [number, number] {
  const keep = 1 - Math.exp((-2 * Math.PI * BASS_HZ) / rate);
  let one = 0;
  let two = 0;
  let all = 0;
  let low = 0;
  for (let i = from; i < to; i++) {
    const v = samples[i];
    one += keep * (v - one);
    two += keep * (one - two);
    all += v * v;
    low += two * two;
  }
  const n = Math.max(1, to - from);
  return [Math.sqrt(all / n), Math.sqrt(low / n)];
}

/** Where a reading sits between the quiet and the loud of the last few seconds. */
class Range {
  private peak = 0;
  private floor = 0;
  constructor(private least: number) {}

  place(x: number, dt: number): number {
    this.peak = Math.max(x, this.peak * Math.exp(-dt / 6), this.least);
    this.floor = x < this.floor ? x : this.floor + (x - this.floor) * (1 - Math.exp(-dt / 2.5));
    // Too quiet to hear: nothing moves.
    if (x < this.least * 0.15) return 0;
    const swing = Math.max(this.peak - this.floor, this.peak * 0.3);
    const within = Math.max(0, Math.min(1, (x - this.floor) / swing));
    return Math.min(1, 0.25 * (x / this.peak) + 0.75 * within);
  }
}

export class Pulse {
  private loud = new Range(0.03);
  private low = new Range(0.015);
  private usual = 0;
  private wait = 0;
  private hit = 0;

  next(rms: number, bassRms: number, dt: number): Hit {
    const level = this.loud.place(rms, dt);
    const bass = this.low.place(bassRms, dt);
    this.wait = Math.max(0, this.wait - dt);
    // A beat fades over a few frames, so a slower screen still sees it.
    this.hit *= Math.exp(-dt / 0.1);
    const jump = bass - this.usual;
    if (this.wait === 0 && bass > 0.45 && jump > 0.2) {
      this.hit = Math.max(this.hit, Math.min(1, 0.4 + jump));
      this.wait = 0.18;
    }
    this.usual += jump * (1 - Math.exp(-dt / (jump > 0 ? 0.09 : 0.25)));
    return { level, bass, onset: this.hit };
  }
}

// ---------- A whole song at once, for players whose sound cannot be heard ----------

export const SHAPE_FPS = 50;

export interface Shape {
  level: Float32Array;
  bass: Float32Array;
  onset: Float32Array;
}

/** Half a minute of a song, a few thousandths of a second to work through. */
const STRETCH = 30 * SHAPE_FPS;

function* shaping(channels: Float32Array[], rate: number): Generator<undefined, Shape> {
  const first = channels[0];
  const second = channels[1] ?? first;
  const size = Math.max(1, Math.round(rate / SHAPE_FPS));
  const frames = Math.floor(first.length / size);
  const shape = { level: new Float32Array(frames), bass: new Float32Array(frames), onset: new Float32Array(frames) };
  const pulse = new Pulse();
  const mono = new Float32Array(size);
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < size; i++) mono[i] = (first[f * size + i] + second[f * size + i]) / 2;
    const [rms, bass] = measure(mono, rate);
    const hit = pulse.next(rms, bass, size / rate);
    shape.level[f] = hit.level;
    shape.bass[f] = hit.bass;
    shape.onset[f] = hit.onset;
    if (f % STRETCH === STRETCH - 1) yield;
  }
  return shape;
}

/** The same readings, taken along a decoded song. */
export function shapeOf(channels: Float32Array[], rate: number): Shape {
  const work = shaping(channels, rate);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

/**
 * The same, letting the screen and taps have their turn now and then, so that a
 * long song does not freeze them while it is measured.
 */
export async function shapeGently(channels: Float32Array[], rate: number, signal?: AbortSignal): Promise<Shape | null> {
  const work = shaping(channels, rate);
  let step = work.next();
  while (!step.done) {
    await new Promise((done) => setTimeout(done));
    if (signal?.aborted) return null;
    step = work.next();
  }
  return step.value;
}

export function shapeAt(shape: Shape, seconds: number): Hit {
  const i = Math.floor(seconds * SHAPE_FPS);
  if (!(i >= 0 && i < shape.level.length)) return { level: 0, bass: 0, onset: 0 };
  return { level: shape.level[i], bass: shape.bass[i], onset: shape.onset[i] };
}
