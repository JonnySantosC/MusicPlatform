// The visualizer's scenes. Each is one full-screen fragment shader.
import type { Scene } from "./options";

export const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const HEADER = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

uniform vec2 uResolution;
uniform vec2 uCenter;
uniform float uTime;
uniform float uFlow;
uniform float uSpin;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform float uFull;   // 0: quiet background, 1: full screen
uniform vec3 uColorA;
uniform vec3 uColorB;

const float TAU = 6.28318530718;

float hash(float n) { return fract(sin(n) * 43758.5453123); }

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec2(1.0, 57.0));
  return mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y);
}

// Brightness, soft clipping and darker corners, shared by the scenes.
vec4 finish(vec3 light, float r) {
  float exposure = mix(0.62, 0.95, uFull) * (1.0 - 0.3 * uFull + (0.35 + 0.35 * uFull) * uLevel + (0.5 + 0.3 * uFull) * uBeat);
  vec3 mapped = 1.0 - exp(-light * exposure * 1.25);
  float vignette = 1.0 - 0.45 * smoothstep(0.55, 1.35, r);
  return vec4(mapped * vignette + uColorA * 0.012, 1.0);
}
`;

// Glowing braided ribbons of dashed light twisting down a tunnel, with sparks
// drifting out of it.
const SPIRAL = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x);

  // Bass sends a ripple outwards.
  r *= 1.0 + uBass * 0.035 * sin(r * 22.0 - uTime * 7.0);
  float lr = log(r);

  // Everything twists more the further in it goes.
  float angle = a + lr * 1.35 + uSpin;
  vec2 ring = vec2(cos(angle), sin(angle));

  // Slow liquid distortion, seamless all the way round.
  float warp = noise(ring * 1.7 + vec2(lr * 1.9 - uFlow * 0.7, uTime * 0.07)) - 0.5;
  float fine = noise(ring * 4.5 + vec2(lr * 5.0 - uFlow * 1.6, -uTime * 0.11)) - 0.5;
  angle += warp * 0.9;

  // Ribbons spiral inwards: "u" counts them, "seat" stays the same along one.
  const float DENSITY = 1.45;
  float u = lr * DENSITY + a / TAU * 2.0 - uFlow;
  float pixel = 1.0 / unit;
  // Screen distance for one step of "u".
  float stepSize = r / (DENSITY + 0.32);

  float width = pixel * (0.9 + 1.5 * uFull) + r * (0.0028 + 0.0022 * uFull) + uBeat * r * 0.006 + uLevel * r * 0.003;

  vec3 color = vec3(0.0);
  float light = 0.0;
  float base = floor(u);
  for (int k = -1; k <= 1; k++) {
    float id = base + float(k);
    float seat = id - a / TAU * 2.0;
    float phase = seat * 2.4;

    float shape = 0.20 * sin(angle * 3.0 + phase + uTime * 0.21)
                + 0.11 * sin(angle * 5.0 - phase * 1.7 - uTime * 0.33)
                + 0.08 * sin(angle * 9.0 + phase * 2.3 + uTime * 0.47)
                + 0.30 * warp + 0.26 * fine;
    float d = u - (id + 0.5) - shape;

    // Three strands braid around each ribbon, each with a fading trail.
    for (int s = 0; s < 3; s++) {
      float fs = float(s);
      float braid = (0.03 + 0.11 * fs * 0.5) * sin(angle * (4.0 + fs * 3.0) + phase * (1.3 + fs) + uTime * (0.4 - 0.23 * fs));
      float off = d - braid - (fs - 1.0) * 0.055;
      float dist = abs(off) * stepSize;

      // Short strokes across the strand, like a long exposure.
      float stroke = 0.3 + 0.7 * smoothstep(-0.35, 0.45, sin(angle * (70.0 + 26.0 * fs) + lr * 150.0 - uTime * 2.2));
      stroke = mix(1.0, stroke, smoothstep(0.06, 0.28, r));

      float core = exp(-dist * dist / (width * width));
      float halo = width / (dist + width * 1.6);
      float trail = off > 0.0 ? exp(-off * 13.0) : 0.0;

      // Strands brighten and fade along their length.
      float along = noise(vec2(seat * 3.1 + fs * 7.0, 0.0) + ring * 1.3 + uTime * 0.09);
      along = smoothstep(0.22, 0.78, along);

      float amount = (core * stroke * 1.25 + halo * halo * 0.6 + trail * stroke * 0.16) * (0.18 + along);
      light += amount;
      color += amount * mix(uColorA, uColorB, smoothstep(0.3, 0.7, noise(vec2(seat * 1.3 + fs, lr * 1.4 - uFlow * 0.5))));
    }
  }

  // Too fine to see at the very centre.
  float centre = smoothstep(0.012, 0.09, r);
  // A second, fainter set of threads fills the space between.
  float v = lr * 3.1 - a / TAU * 3.0 - uFlow * 1.7;
  float thread = abs(fract(v + 0.35 * sin(angle * 4.0 + uTime * 0.3) + 0.6 * warp) - 0.5) * r / 2.9;
  float faint = exp(-thread * thread / (width * width * 0.45)) * smoothstep(0.45, 0.85, noise(ring * 2.6 + vec2(lr * 2.0, uTime * 0.13)));
  faint *= 0.6 + 0.4 * sin(angle * 120.0 + lr * 90.0 - uTime * 3.0);
  color += uColorB * faint * (0.28 + 0.22 * uFull);

  color *= centre;
  light *= centre;

  // Sparks streaming out of the tunnel.
  float sectors = 110.0;
  float sector = floor((a / TAU + 0.5) * sectors);
  float seed = hash(sector * 17.13);
  float travel = fract(lr * 0.42 - uTime * (0.025 + 0.05 * seed) - uFlow * 0.18 + seed * 9.0);
  float across = abs(fract((a / TAU + 0.5) * sectors) - 0.5) * r * TAU / sectors;
  float spark = exp(-pow((travel - 0.5) * 38.0, 2.0)) * exp(-pow(across / (pixel * 1.3 + r * 0.0018), 2.0));
  spark *= step(0.62 - 0.2 * uFull, seed) * smoothstep(0.08, 0.4, r);

  float exposure = mix(0.62, 0.95, uFull) * (1.0 - 0.3 * uFull + (0.35 + 0.35 * uFull) * uLevel + (0.55 + 0.3 * uFull) * uBeat);
  vec3 lit = color * exposure;
  // The brightest points burn towards white.
  lit += vec3(1.0, 0.96, 0.86) * smoothstep(1.1, 3.2, light * exposure) * 0.45;
  lit += mix(uColorA, vec3(1.0), 0.65) * spark * (0.5 + 0.5 * uFull + uBeat);

  // A faint warm haze in the depth.
  lit += uColorB * (0.035 + 0.05 * uBass) * exp(-r * 2.2);

  vec3 mapped = 1.0 - exp(-lit * 1.25);
  float vignette = 1.0 - 0.45 * smoothstep(0.55, 1.35, r);
  gl_FragColor = vec4(mapped * vignette + uColorA * 0.012, 1.0);
}
`;

// Curtains of northern light that rise with the bass.
const AURORA = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);

  vec3 light = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float x = p.x * (1.1 + 0.35 * fi) + fi * 7.3;
    float wave = 0.10 * sin(x * 2.1 + uTime * (0.25 + 0.07 * fi) + uSpin * 0.6)
               + 0.24 * (noise(vec2(x * 1.4 - uFlow * 0.9, uTime * 0.09 + fi * 3.0)) - 0.5);
    float y = p.y - (-0.30 + 0.15 * fi + wave * (1.0 + 1.1 * uBass + 0.6 * uLevel));
    float thick = 0.004 + 0.002 * uFull + 0.007 * uBeat;
    float edge = exp(-y * y / (thick * thick));
    // A crisp lower hem with a long soft rise above it.
    float curtain = y > 0.0 ? exp(-y * (7.5 - 3.0 * uLevel - 2.0 * uBeat)) : exp(y * 34.0);
    float rays = 0.45 + 0.55 * noise(vec2(x * 24.0 + sin(uTime * 0.2) * 3.0, uTime * 0.6 + fi));
    rays *= 0.65 + 0.35 * noise(vec2(x * 70.0 - uFlow * 6.0, fi * 11.0));
    vec3 tint = mix(uColorA, uColorB, 0.5 + 0.5 * sin(fi * 1.7 + x * 1.3 + uTime * 0.2));
    light += tint * (curtain * rays * (0.34 + 0.08 * fi) + edge * 0.45);
  }

  // A few stars behind.
  vec2 cell = floor(gl_FragCoord.xy / 3.0);
  float seed = hash(dot(cell, vec2(12.9898, 78.233)));
  light += vec3(step(0.9982, seed)) * max(0.0, 0.3 + 0.3 * sin(uTime * 2.0 + seed * 900.0)) * smoothstep(-0.2, 0.3, p.y);

  gl_FragColor = finish(light, length(p) * 0.85);
}
`;

// Rings that travel out from a beating centre.
const RINGS = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x);
  float pixel = 1.0 / unit;
  vec2 ring = vec2(cos(a), sin(a));

  vec3 light = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float phase = fract(fi / 7.0 + uFlow * 0.35);
    float wobble = (noise(ring * 3.0 + vec2(fi * 9.0, uTime * 0.4)) - 0.5) * (0.04 + 0.2 * uBass) * phase;
    float d = abs(r - (0.12 + phase * phase * 1.05) - wobble);
    float width = pixel * (1.0 + 1.4 * uFull) + 0.0015 + 0.006 * uBeat;
    float glow = width / (d + width);
    light += mix(uColorA, uColorB, phase) * glow * glow * (1.0 - phase) * smoothstep(0.0, 0.12, phase) * 1.5;
  }

  // Bars around the centre, dancing with the sound.
  float sectors = 96.0;
  float at = (a / TAU + 0.5) * sectors;
  float sector = floor(at);
  float core = 0.15 + 0.03 * uBass + 0.014 * uBeat;
  float height = 0.012 + (0.03 + 0.2 * uLevel + 0.12 * uBeat) * noise(vec2(sector * 0.73, uTime * 2.4));
  float gap = r * TAU / sectors;
  float across = abs(fract(at) - 0.5) * gap;
  float bar = (1.0 - smoothstep(gap * 0.3 - pixel, gap * 0.3, across)) * step(core, r) * (1.0 - smoothstep(core + height - pixel, core + height, r));
  light += mix(uColorA, vec3(1.0), 0.25) * bar;
  light += uColorA * exp(-pow((r - core + 0.012) / (0.008 + 0.006 * uBeat), 2.0));
  light += uColorB * (0.06 + 0.22 * uBass + 0.14 * uBeat) * exp(-r * 4.0);

  gl_FragColor = finish(light, r);
}
`;

// Flying through stars and coloured cloud.
const STARS = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  vec2 dir = p / r;
  float pixel = 1.0 / unit;

  vec3 light = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float depth = fract(fi * 0.25 + uFlow * 0.45 + uTime * 0.012);
    float scale = mix(24.0, 2.5, depth);
    float fade = smoothstep(0.0, 0.25, depth) * (1.0 - smoothstep(0.82, 1.0, depth));
    vec2 q = p * scale + fi * 37.7;
    vec2 cell = floor(q);
    float seed = hash(dot(cell, vec2(127.1, 311.7)));
    vec2 offset = vec2(hash(seed * 91.7), hash(seed * 47.3)) - 0.5;
    vec2 d = (fract(q) - 0.5 - offset * 0.6) / scale;
    // Stretched along the way they are flying, more on the beat.
    float along = dot(d, dir);
    float across = d.x * dir.y - d.y * dir.x;
    float size = pixel * (1.0 + 1.8 * depth) * (1.0 + 0.6 * uBeat);
    float stretch = 1.0 + (1.0 + 9.0 * uBeat + 6.0 * uLevel) * r * depth;
    float star = exp(-(along * along / (size * size * stretch * stretch) + across * across / (size * size)));
    vec3 tint = mix(uColorA, uColorB, hash(seed * 13.0));
    light += mix(tint, vec3(1.0), 0.35) * star * fade * step(0.45, seed) * 2.0;
  }

  float cloud = noise(p * 2.2 + vec2(uTime * 0.03, uFlow * 0.15));
  float wisp = noise(p * 5.0 - vec2(uFlow * 0.25, uTime * 0.02));
  light += mix(uColorA, uColorB, wisp) * pow(cloud * wisp, 2.0) * (0.55 + 0.6 * uLevel + 0.5 * uBeat);
  light += uColorB * (0.04 + 0.12 * uBass) * exp(-r * 3.0);

  gl_FragColor = finish(light, r);
}
`;

const BODIES: Record<Scene, string> = { spiral: SPIRAL, aurora: AURORA, rings: RINGS, stars: STARS };

export const fragmentFor = (scene: Scene) => HEADER + BODIES[scene];
