// Soap bubbles floating up through the dark: see-through, with vivid colours
// running round their skins. A few in the quiet; many, of every size, when the
// music is strong, blown out in little strings on the beats.
import { clear, COMMON, feed, program, shared, SHARP, type Build, type Frame } from "./kit";

export const MOST_BUBBLES = 220;

export interface Bubble {
  /** In screen heights: x from 0 to the screen's width, y from the bottom. */
  x: number;
  y: number;
  r: number;
  /** Upwards, and the slow slide to one side. */
  speed: number;
  slide: number;
  /** How it wanders from side to side. */
  sway: number;
  phase: number;
  /** Which colour leads on this one. */
  hue: number;
}

export interface Sound {
  level: number;
  bass: number;
  beat: number;
}

/** The colour each new one is led by, in turn: mostly blues and pinks. */
const LEADS = [0.02, 0.8, 0.39, 0.95, 0.19, 0.76, 0.56];

/** The bubbles on screen, moved on as time passes. */
export class Flock {
  list: Bubble[] = [];
  private owed = 0;
  private struck = false;
  private seed = 41;
  private made = 0;
  private started = false;

  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** A new one: at `x` if given, and at `y` or else just below the screen. */
  private born(aspect: number, loud: number, at: { x?: number; y?: number; below?: number } = {}) {
    if (this.list.length >= MOST_BUBBLES) return;
    const pick = this.random();
    const big = 0.1 + 0.07 * loud;
    const size =
      pick < big
        ? 0.088 + this.random() * 0.04
        : pick < big + 0.5
          ? 0.046 + this.random() * 0.034
          : 0.016 + this.random() * 0.022;
    // A narrow screen gets smaller ones, so they do not crowd it.
    const r = size * Math.min(1, 0.25 + aspect * 0.75);
    this.made += 1;
    this.list.push({
      x: at.x ?? this.random() * aspect,
      y: at.y ?? -r - 0.01 - (at.below ?? this.random() * 0.06),
      r,
      speed: 0.062 + r * 0.36 + this.random() * 0.036,
      slide: (this.random() - 0.5) * 0.028,
      sway: 0.5 + this.random() * 1.1,
      phase: this.random() * 6.2831853,
      hue: LEADS[this.made % LEADS.length] + (this.random() - 0.5) * 0.07,
    });
  }

  step(dt: number, sound: Sound, aspect: number, share = 1) {
    const loud = Math.min(1, Math.max(0, sound.level * 1.05 + sound.bass * 0.25));
    // A wide screen needs more of them to look as full.
    const room = Math.min(1.85, Math.max(1, 0.55 + aspect * 0.7)) * share;
    if (!this.started) {
      this.started = true;
      for (let i = 0; i < Math.round(8 * room); i++) this.born(aspect, 0, { y: this.random() });
    }
    this.owed += dt * (0.65 + 4 * loud * loud * loud) * room;
    while (this.owed >= 1) {
      this.owed -= 1;
      this.born(aspect, loud);
    }
    // A strong beat blows out a little string of them.
    if (sound.beat > 0.4 && !this.struck) {
      this.struck = true;
      const many = Math.round(2.6 * loud * loud * room);
      const from = this.random() * aspect;
      for (let i = 0; i < many; i++)
        this.born(aspect, loud, { x: from + (this.random() - 0.5) * 0.2, below: i * 0.07 });
    } else if (sound.beat < 0.25) this.struck = false;

    const lift = 1 + 0.6 * loud + 0.5 * sound.beat;
    for (const bubble of this.list) {
      bubble.y += dt * bubble.speed * lift;
      bubble.x += dt * bubble.slide;
    }
    this.list = this.list.filter((bubble) => bubble.y - bubble.r < 1.02);
  }
}

/** How far the drawn square reaches past the bubble, for its faint glow. */
const REACH = 1.12;

const VERTEX = `
attribute vec4 aPlace; // centre, then half width and half height
attribute vec2 aCorner;
attribute vec3 aLook; // colour, how far it has turned, strength
uniform vec2 uRes;
varying vec2 vP;
varying vec3 vLook;
varying float vPx;
void main() {
  vP = aCorner * ${REACH.toFixed(2)};
  vec2 at = aPlace.xy + vP * aPlace.zw;
  gl_Position = vec4(at.x * uRes.y / uRes.x * 2.0 - 1.0, at.y * 2.0 - 1.0, 0.0, 1.0);
  vLook = aLook;
  vPx = aPlace.w * uRes.y;
}
`;

const FRAGMENT =
  SHARP +
  COMMON +
  `
uniform float uBeat;
uniform float uLevel;
varying vec2 vP;
varying vec3 vLook;
varying float vPx;

// The colours of a soap film: blue, turquoise, lime, gold, magenta and round.
vec3 film(float t) {
  t = fract(t) * 5.0;
  vec3 blue = vec3(0.05, 0.38, 1.0);
  vec3 sea = vec3(0.0, 0.93, 0.85);
  vec3 lime = vec3(0.42, 1.0, 0.08);
  vec3 gold = vec3(1.0, 0.8, 0.08);
  vec3 pink = vec3(1.0, 0.05, 0.66);
  if (t < 1.0) return mix(blue, sea, t);
  if (t < 2.0) return mix(sea, lime, t - 1.0);
  if (t < 3.0) return mix(lime, gold, t - 2.0);
  if (t < 4.0) return mix(gold, pink, t - 3.0);
  return mix(pink, blue, t - 4.0);
}

// A small bright window reflected on the skin.
float pane(vec2 at, vec2 size) {
  vec2 q = (vP - at) / size;
  q *= q;
  return 1.0 - smoothstep(0.5, 1.2, q.x * q.x + q.y * q.y);
}

void main() {
  float d = length(vP);
  float soft = 1.5 / max(vPx, 3.0);
  float inside = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, d);
  float past = (d - 1.0) * 24.0;
  float halo = exp(-past * past) * 0.1;
  if (inside + halo < 0.004) discard;

  float around = atan(vP.y, vP.x + 0.00001);
  float seed = vLook.x;
  float turn = vLook.y;
  // One colour leads on each bubble, shading a little as it goes round.
  float tint = seed + 0.12 * sin(around + turn + seed * 17.0) + 0.08 * sin(2.0 * around - turn * 1.3 + seed * 5.0) + 0.07 * d;
  vec3 skin = film(tint);

  // A broad coloured rim, stronger on some sides than others.
  float rim = pow(smoothstep(0.46, 1.0, d), 2.3);
  float sides = 0.62 + 0.38 * sin(around * 2.0 + seed * 31.0 - turn * 0.7);
  vec3 light = skin * rim * sides;
  // Two other colours lie along parts of the rim and slowly travel.
  float a = turn * 0.6 + seed * 6.2831853;
  float band = (d - 0.85) * 10.0;
  band = exp(-band * band);
  light += film(seed + 0.37) * band * smoothstep(0.2, 1.0, cos(around - a)) * 0.85;
  light += film(seed + 0.65) * band * smoothstep(0.45, 1.0, cos(around - a * 0.7 - 2.5)) * 0.75;
  // The very edge is a fine bright line.
  float line = smoothstep(1.0 - max(0.06, 1.6 / max(vPx, 3.0)), 0.99, d);
  light += mix(film(tint + 0.22), vec3(1.0), 0.3) * line * (0.3 + 0.3 * sides);

  // Reflections that swim on the glass: a curved one and a soft one.
  band = (d - 0.64) * 7.5;
  band = exp(-band * band);
  light += film(seed + 0.52) * band * smoothstep(0.45, 1.0, cos(around + a * 0.8)) * 0.6;
  vec2 q = vP - vec2(cos(a), sin(a)) * 0.42;
  light += film(seed + 0.8) * exp(-dot(q, q) * 15.0) * 0.42;
  // Ripples low inside, as on a slowly turning bubble.
  float ripple = 0.5 + 0.5 * sin(length(vP - vec2(0.16 * cos(a), 0.34)) * 23.0 - turn * 1.5);
  ripple *= ripple;
  ripple *= ripple;
  light += film(seed + 0.2) * ripple * (1.0 - smoothstep(0.55, 0.9, d)) * (1.0 - smoothstep(-0.5, 0.2, vP.y)) * 0.2;
  // Barely there in the middle, so the dark shows through.
  light += skin * 0.03 + film(seed + 0.5) * d * d * d * 0.05;

  // Windows of light above and below, and a pin of colour.
  light += vec3(1.0) * pane(vec2(0.1, 0.74), vec2(0.09, 0.042)) * 0.95;
  light += vec3(0.85, 0.92, 1.0) * pane(vec2(-0.06, -0.73), vec2(0.065, 0.03)) * 0.55;
  float pin = 1.0 - smoothstep(0.015, 0.075, length(vP - vec2(-0.36, 0.34)));
  light += mix(film(seed + 0.85), vec3(1.0), 0.45) * pin * 0.85;

  light *= 1.0 + 0.35 * uBeat + 0.15 * uLevel;
  vec3 color = tinted(light * inside + skin * halo, fract(seed * 3.0));
  gl_FragColor = vec4(color * vLook.z, 1.0);
}
`;

const CORNERS = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
const PER = 9; // floats for one corner

export const bubbles: Build = (gl) => {
  const made = program(gl, VERTEX, FRAGMENT, ["aPlace", "aCorner", "aLook"]);
  if (!made) return null;
  const data = new Float32Array(MOST_BUBBLES * 6 * PER);
  const points = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, points);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
  const flock = new Flock();
  let last: number | null = null;

  return {
    draw(frame: Frame) {
      // The clock stands still with the picture, so nothing leaps after a rest.
      const dt = last === null ? 0 : Math.min(0.1, Math.max(0, frame.clock - last));
      last = frame.clock;
      flock.step(dt, frame, frame.width / frame.height, frame.detail < 0.8 ? 0.6 : 1);

      clear(gl, [0, 0, 0]);
      let n = 0;
      for (const b of flock.list) {
        const x = b.x + Math.sin(b.phase + frame.clock * b.sway) * (0.005 + b.r * 0.18);
        // A soap bubble is never quite still: it swells to one side and back.
        const wobble = 0.022 * Math.sin(b.phase * 3 + frame.clock * (1.6 + b.sway));
        const r = b.r * (1 + 0.08 * frame.beat);
        const turn = b.phase + frame.clock * 0.35 * b.sway;
        for (let c = 0; c < 6; c++) {
          data[n++] = x;
          data[n++] = b.y;
          data[n++] = r * (1 + wobble);
          data[n++] = r * (1 - wobble);
          data[n++] = CORNERS[c * 2];
          data[n++] = CORNERS[c * 2 + 1];
          data[n++] = b.hue;
          data[n++] = turn;
          data[n++] = 0.95;
        }
      }
      if (!n) return;
      // Each adds its light to what is behind without washing out to white.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      shared(gl, made, frame);
      gl.bindBuffer(gl.ARRAY_BUFFER, points);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n));
      feed(gl, points, [4, 2, 3]);
      gl.drawArrays(gl.TRIANGLES, 0, n / PER);
    },
  };
};
