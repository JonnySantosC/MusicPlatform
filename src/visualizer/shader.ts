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

// A flower of dashed light that opens with the music, shedding sparks.
const BLOOM = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x);

  vec3 light = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float turn = a + uSpin * (mod(fi, 2.0) < 0.5 ? 0.7 : -0.5) + fi * 0.9;
    float petals = 5.0 + mod(fi, 3.0);
    float open = 1.0 + 0.22 * uBass + 0.14 * uBeat;
    float rose = (0.09 + 0.075 * fi) * open * (1.0 + 0.24 * sin(petals * turn + uTime * 0.3 + fi));
    float band = 0.016 + 0.007 * fi + 0.022 * uLevel + 0.016 * uBeat;
    float near = exp(-pow((r - rose) / band, 2.0));
    // Each petal is its own patch of light, with dark between them.
    float patch = smoothstep(-0.15, 0.55, sin(petals * turn * 0.5 + fi * 2.0) * sin(petals * turn + uTime * 0.17));
    // Dashes: short strokes set out around the circle.
    vec2 cell = vec2(turn / TAU * (90.0 + 30.0 * fi), r * unit / (5.0 + 2.0 * uFull) - uFlow * 9.0);
    float seed = hash(dot(floor(cell), vec2(12.9898, 78.233)));
    vec2 f = fract(cell) - 0.5;
    float dash = exp(-(f.x * f.x * 9.0 + f.y * f.y * 14.0)) * step(0.3, seed);
    float amount = near * patch * (0.12 + 2.1 * dash * (0.6 + 0.4 * sin(uTime * 3.0 + seed * 40.0)));
    light += mix(uColorA, uColorB, 0.22 * fi) * amount;
  }

  // Sparks thrown outwards, drawn out along the way they fly.
  float sectors = 130.0;
  float turn = fract((a + uSpin * 0.2) / TAU) * sectors;
  float seed = hash(floor(turn) * 7.31);
  float travel = fract(log(r) * 0.55 - uFlow * (0.25 + 0.2 * seed) - uTime * 0.02 + seed * 11.0);
  float across = abs(fract(turn) - 0.5) * r * TAU / sectors;
  float streak = exp(-pow((travel - 0.5) * (22.0 - 10.0 * uLevel), 2.0)) * exp(-pow(across / (1.6 / unit + r * 0.003), 2.0));
  light += mix(uColorA, vec3(1.0), 0.4) * streak * step(0.55 - 0.2 * uFull, seed) * smoothstep(0.12, 0.45, r) * (1.1 + uBeat);

  // Soft lamps far off, and faint echoes of the flower.
  vec2 lamp = vec2(a / TAU * 24.0, log(r) * 3.6 - uFlow * 0.7);
  float glow = hash(dot(floor(lamp), vec2(41.3, 289.1)));
  light += uColorB * exp(-dot(fract(lamp) - 0.5, fract(lamp) - 0.5) * 22.0) * step(0.8, glow) * 0.22 * smoothstep(0.25, 0.6, r);
  light += uColorA * 0.035 * (0.5 + 0.5 * sin(log(r) * 26.0 - uTime * 0.8)) * smoothstep(0.2, 0.7, r);

  vec4 lit = finish(light * 1.15, r);
  gl_FragColor = vec4(lit.rgb + uColorB * (0.07 + 0.05 * uBass), 1.0);
}
`;

// A furred sphere of light that bristles with the bass.
const ORB = `
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n = dot(i, vec3(1.0, 57.0, 113.0));
  return mix(
    mix(mix(hash(n), hash(n + 1.0), f.x), mix(hash(n + 57.0), hash(n + 58.0), f.x), f.y),
    mix(mix(hash(n + 113.0), hash(n + 114.0), f.x), mix(hash(n + 170.0), hash(n + 171.0), f.x), f.y),
    f.z);
}

vec3 turned(vec3 v) {
  float t = uSpin * 0.55 + uTime * 0.05;
  float c = cos(t);
  float s = sin(t);
  v = vec3(c * v.x + s * v.z, v.y, c * v.z - s * v.x);
  return vec3(v.x, 0.94 * v.y - 0.34 * v.z, 0.34 * v.y + 0.94 * v.z);
}

void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.05 * uBeat + 0.03 * uBass);
  float r = length(p) + 1e-4;
  vec2 dir = p / r;

  float base = 0.29 + 0.1 * uFull + 0.02 * uLevel;
  float reach = 0.1 + 0.2 * uBass + 0.12 * uBeat;

  // The outline: broad lumps with fine bristles on them.
  vec3 rim = turned(vec3(dir, 0.0));
  float lump = noise3(rim * 3.2 + vec3(0.0, 0.0, uTime * 0.35));
  float bristle = noise3(rim * 17.0 + vec3(uTime * 0.6));
  float hair = noise(vec2(atan(p.y, p.x) * 60.0, uTime * 1.3));
  float edge = base * (1.0 + reach * (lump * 1.3 - 0.45) + 0.09 * bristle + (0.04 + 0.07 * uBeat) * hair);

  vec3 light = vec3(0.0);
  float inside = 1.0 - smoothstep(edge - 0.012 - 0.01 * uBeat, edge, r);
  if (inside > 0.0) {
    float k = min(r / edge, 1.0);
    vec3 n = turned(vec3(dir * k, sqrt(1.0 - k * k)));
    float big = noise3(n * 3.2 + vec3(0.0, 0.0, uTime * 0.35));
    float small = noise3(n * 8.0 - vec3(uTime * 0.25));
    float grain = noise3(n * 42.0);
    float peak = pow(clamp(big * 0.75 + small * 0.55 - 0.25, 0.0, 1.0), 1.8);
    vec3 third = mix(uColorA.gbr, uColorB.brg, 0.5);
    vec3 tint = mix(uColorA, uColorB, smoothstep(-0.6, 0.6, n.x + 0.6 * (small - 0.5)));
    tint = mix(tint, third, smoothstep(0.15, 0.9, n.y + (big - 0.5)) * 0.7);
    float shade = 0.22 + 0.55 * pow(k, 3.0) + peak * (1.5 + 0.8 * uBeat);
    light += tint * shade * (0.45 + 1.1 * grain * grain) * inside;
    light += vec3(1.0) * pow(peak, 2.0) * grain * 0.35 * inside;
  }
  // A breath of light around it.
  float outside = max(r - edge, 0.0);
  light += mix(uColorA, uColorB, 0.5 + 0.5 * dir.x) * exp(-outside * (26.0 - 10.0 * uLevel)) * step(edge - 0.012, r) * (0.35 + 0.5 * uBeat);
  light += uColorB * (0.02 + 0.05 * uBass) * exp(-r * 2.4);

  gl_FragColor = finish(light * (1.0 - 0.3 * uFull), r * 0.8);
}
`;

// Looking down a ringed tunnel; every beat sends a ring rushing out.
const RIPPLES = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x);
  // Mirrored left to right and top to bottom, so there is no seam.
  float m = atan(abs(p.y), abs(p.x));

  float teeth = noise(vec2(m * 46.0, uTime * 0.6)) - 0.5;
  float finer = noise(vec2(m * 130.0, log(r) * 6.0 - uFlow * 2.0)) - 0.5;
  float depth = log(r) * 2.6 - uFlow * 1.5 - uTime * 0.03;
  float jag = teeth * (0.34 + 0.5 * uBass + 0.3 * uBeat) + finer * 0.3;
  float v = depth + jag;
  float ring = floor(v);
  float f = fract(v);

  // A bright lip, fading back into the dark behind it.
  float body = pow(f, 2.2);
  float lip = smoothstep(0.86, 0.97, f) * (1.0 - smoothstep(0.97, 1.0, f));
  float seed = hash(ring * 19.7);
  vec3 tint = mix(uColorA, uColorB, smoothstep(0.25, 0.75, seed));
  float speck = noise(vec2(m * 260.0, v * 22.0));
  float amount = body * (0.3 + 0.9 * seed) * (0.45 + 0.9 * speck) + lip * (0.7 + 1.1 * uBeat);
  vec3 light = tint * amount * (0.75 + 0.6 * uLevel);
  light += vec3(1.0) * lip * speck * (0.12 + 0.3 * uBeat);

  // The horizon: a line of light straight across.
  float line = exp(-pow(p.y / (0.006 + 0.012 * uBeat + 0.05 * (noise(vec2(abs(p.x) * 30.0, uTime * 2.0)) * uBass)), 2.0));
  light += mix(uColorA, vec3(1.0), 0.3) * line * (0.35 + 0.8 * uLevel) * smoothstep(0.05, 0.3, r);
  // Rays standing out from the middle.
  light += uColorB * pow(noise(vec2(a * 34.0, uTime * 0.25)), 5.0) * (0.25 + 0.6 * uBeat) * smoothstep(0.15, 0.7, r);

  light *= smoothstep(0.015, 0.11, r);
  gl_FragColor = finish(light * 0.95, r * 0.85);
}
`;

// Flying into a tunnel of out-of-focus lamps joined by fine threads.
const DOTS = `
void main() {
  float unit = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution) / unit - uCenter;
  p /= 1.0 + uFull * (0.075 * uBeat + 0.045 * uBass);
  float r = length(p) + 1e-4;
  float a = atan(p.y, p.x);
  float lr = log(r);

  vec3 light = vec3(0.0);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float count = 26.0 + 11.0 * fi;
    float rows = count / TAU;
    float turn = fract((a + uSpin * (0.3 + 0.15 * fi) + fi * 1.3 + lr * 0.35) / TAU) * count;
    float depth = lr * rows - uFlow * (1.6 + 0.7 * fi) - uTime * (0.05 + 0.03 * fi);
    vec2 cell = vec2(floor(turn), floor(depth));
    float seed = hash(dot(cell, vec2(127.1, 311.7)) + fi * 53.0);
    if (seed < 0.5) continue;
    float size = (0.09 + 0.33 * pow(hash(seed * 71.0), 3.0)) * (1.0 + 0.35 * uBeat + 0.2 * uBass);
    size = min(size, 0.46);
    vec2 offset = (vec2(hash(seed * 91.7), hash(seed * 47.3)) - 0.5) * (1.0 - 2.0 * size);
    float d = length(vec2(fract(turn), fract(depth)) - 0.5 - offset);
    // Far ones are sharp, near ones blur.
    float soft = mix(0.2, 0.6, smoothstep(0.1, 0.9, r) * hash(seed * 29.0));
    float disc = 1.0 - smoothstep(size * (1.0 - soft), size * (1.0 + 0.15), d);
    float glow = exp(-d * d / (size * size * 2.2)) * 0.3;
    float pick = hash(seed * 13.0);
    vec3 tint = pick < 0.5 ? mix(uColorA, uColorB, pick * 2.0) : mix(uColorB, uColorA.brg, (pick - 0.5) * 1.4);
    float twinkle = 0.75 + 0.25 * sin(uTime * 2.0 + seed * 60.0);
    light += tint * (disc + glow) * twinkle * (0.8 + 0.9 * uLevel + 0.7 * uBeat) * smoothstep(0.035, 0.16, r);
  }

  // Threads between them.
  for (int j = 0; j < 2; j++) {
    float fj = float(j);
    float lean = fj < 0.5 ? 1.0 : -1.0;
    float v = (a + uSpin * 0.3) / TAU * 22.0 + lean * (lr * 5.0 - uFlow * 1.8) + noise(vec2(cos(a), sin(a)) * 3.0 + lr) * 0.8;
    float thread = abs(fract(v) - 0.5) * r * TAU / 22.0;
    light += uColorB * exp(-pow(thread * unit / 0.9, 2.0)) * (0.06 + 0.12 * uLevel + 0.1 * uBeat) * smoothstep(0.06, 0.4, r);
  }
  light += uColorA * (0.02 + 0.06 * uBass) * exp(-r * 3.0);

  vec4 lit = finish(light, r * 0.85);
  gl_FragColor = vec4(lit.rgb + uColorB.brg * 0.035, 1.0);
}
`;

const BODIES: Record<Scene, string> = {
  spiral: SPIRAL, aurora: AURORA, rings: RINGS, stars: STARS,
  bloom: BLOOM, orb: ORB, ripples: RIPPLES, dots: DOTS,
};

export const fragmentFor = (scene: Scene) => HEADER + BODIES[scene];
