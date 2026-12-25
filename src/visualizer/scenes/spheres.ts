// Two round things: a ball bristling with spikes, and a marbled globe.
import {
  BANDS, buffer, clear, COMMON, facing, feed, lens, NOISE, program, shared, SHARP, view, type Build, type Frame,
} from "./kit";

/** A ball of rows and columns: the directions of its points and its triangles. */
function ball(rows: number, columns: number) {
  const points = new Float32Array((rows + 1) * (columns + 1) * 3);
  const order = new Uint16Array(rows * columns * 6);
  let n = 0;
  for (let r = 0; r <= rows; r++) {
    const up = Math.PI * (r / rows - 0.5);
    for (let c = 0; c <= columns; c++) {
      const round = (c / columns) * Math.PI * 2;
      points.set([Math.cos(up) * Math.cos(round), Math.sin(up), Math.cos(up) * Math.sin(round)], n++ * 3);
    }
  }
  let e = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const a = r * (columns + 1) + c;
      const b = a + columns + 1;
      order.set([a, b, a + 1, a + 1, b, b + 1], e);
      e += 6;
    }
  }
  return { points, order };
}

const front = facing([0, 0, 5], [0, 0, 0]);

// ---- the bristling ball ----

const SURFACE = `
uniform float uTime;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform mat4 uView;
vec3 turn(vec3 p) {
  float a = uTime * 0.11;
  float c = cos(a);
  float s = sin(a);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  float b = 0.25 * sin(uTime * 0.07);
  return vec3(p.x, p.y * cos(b) - p.z * sin(b), p.y * sin(b) + p.z * cos(b));
}
// How far out the skin is in this direction: lumps that slowly change.
float skin(vec3 dir) {
  float big = noise(dir * 4.6 + vec3(0.0, uTime * 0.37, 0.0));
  float fine = noise(dir * 9.2 - vec3(uTime * 0.29, 0.0, 0.0));
  return 0.83 + big * big * (0.34 + 0.18 * uBass + 0.08 * uBeat) + fine * 0.1;
}
// Green at the crown, blue in the middle, violet at the sides, warm underneath.
vec3 shade(vec3 n) {
  vec3 color = vec3(0.14, 0.16, 0.72);
  color = mix(color, vec3(0.1, 0.62, 0.75), smoothstep(0.2, 0.62, n.y));
  color = mix(color, vec3(0.2, 0.85, 0.35), smoothstep(0.62, 0.95, n.y));
  color = mix(color, vec3(0.55, 0.16, 0.72), smoothstep(0.25, 0.85, abs(n.x) - n.y * 0.4));
  color = mix(color, vec3(0.85, 0.3, 0.6), smoothstep(-0.2, -0.65, n.y));
  color = mix(color, vec3(0.95, 0.52, 0.18), smoothstep(-0.68, -0.95, n.y));
  return color;
}
`;

const CORE =
  COMMON +
  NOISE +
  SURFACE +
  `
attribute vec3 aDir;
varying vec3 vColor;
void main() {
  vec3 dir = turn(aDir);
  float r = skin(aDir);
  gl_Position = uView * vec4(dir * r, 1.0);
  float limb = 1.0 - abs(dir.z);
  float ridge = smoothstep(0.86, 1.1, r);
  vColor = tinted(shade(dir), dir.y * 0.5 + 0.5) * (0.08 + 0.42 * ridge + 0.3 * limb * limb) * (0.9 + 1.1 * uLevel);
}
`;

const SPIKE =
  COMMON +
  BANDS +
  NOISE +
  SURFACE +
  `
attribute vec4 aSpike; // direction, and which corner (-1, 1 at the root, 0 at the tip)
uniform float uAspect;
uniform float uWide;
varying vec3 vColor;
void main() {
  vec3 base = aSpike.xyz;
  float tip = 1.0 - abs(aSpike.w);
  float r = skin(base);
  float own = hash(base * 57.0);
  float heard = band(own * 16.0);
  float reach = 0.04 + 0.12 * smoothstep(0.85, 1.1, r) + 0.19 * own * own + 0.11 * uLevel * (0.4 + own) + 0.16 * heard * heard * own + 0.07 * uBeat * step(0.8, own);
  vec3 dir = turn(base);
  vec3 at = dir * (r - 0.015 + reach * tip);
  vec4 p = uView * vec4(at, 1.0);
  // Widen the root across the spike as it looks on screen.
  vec4 q = uView * vec4(dir * (r + 0.3), 1.0);
  vec2 ahead = q.xy / q.w - p.xy / p.w;
  ahead.x *= uAspect;
  vec2 across = vec2(-ahead.y, ahead.x) / (length(ahead) + 0.0001);
  across.x /= uAspect;
  p.xy += across * aSpike.w * uWide * p.w;
  gl_Position = p;
  float ridge = smoothstep(0.86, 1.1, r);
  float facingUs = 0.55 + 0.45 * (1.0 - abs(dir.z));
  vec3 root = shade(dir) * (0.22 + 0.55 * ridge);
  vec3 end = mix(shade(dir), vec3(1.0), 0.5 + 0.35 * uLevel) * (0.75 + 0.5 * ridge + 0.4 * own);
  vColor = tinted(mix(root, end, tip), dir.y * 0.5 + 0.5) * facingUs * (1.05 + 0.9 * uLevel);
}
`;

const PLAIN =
  SHARP +
  `
varying vec3 vColor;
void main() {
  gl_FragColor = vec4(vColor, 1.0);
}
`;

export const urchin: Build = (gl) => {
  const core = program(gl, CORE, PLAIN, ["aDir"]);
  const spike = program(gl, SPIKE, PLAIN, ["aSpike"]);
  if (!core || !spike) return null;
  const shell = ball(100, 200);
  const shellPoints = buffer(gl, shell.points);
  const shellOrder = buffer(gl, shell.order, true);
  const count = 12000;
  const data = new Float32Array(count * 3 * 4);
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let v = 0;
  for (let i = 0; i < count; i++) {
    // Evenly spread, then nudged, and in a mixed order so fewer still cover it all.
    const k = (i * 7919) % count;
    const y = 1 - (2 * (k + random())) / count;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const round = k * 2.39996323 + random() * 0.03;
    for (const corner of [-1, 1, 0]) data.set([Math.cos(round) * r, y, Math.sin(round) * r, corner], v++ * 4);
  }
  const spikes = buffer(gl, data);
  return {
    draw(frame: Frame) {
      clear(gl, [0, 0, 0]);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const tan = lens(2 * Math.atan(1 / (5 * 0.71)) * (180 / Math.PI), frame, 1.0);
      const aspect = frame.width / frame.height;
      const matrix = view(tan, aspect, front.eye, front.right, front.up, front.back);

      shared(gl, core, frame);
      gl.uniformMatrix4fv(core.at("uView"), false, matrix);
      feed(gl, shellPoints, [3]);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, shellOrder);
      gl.drawElements(gl.TRIANGLES, shell.order.length, gl.UNSIGNED_SHORT, 0);

      shared(gl, spike, frame);
      gl.uniformMatrix4fv(spike.at("uView"), false, matrix);
      gl.uniform1f(spike.at("uAspect"), aspect);
      // About a pixel and a half at the root, whatever the screen.
      gl.uniform1f(spike.at("uWide"), Math.max(0.0052, 3 / frame.height));
      feed(gl, spikes, [4]);
      gl.drawArrays(gl.TRIANGLES, 0, Math.round(count * Math.max(0.45, frame.detail)) * 3);
      gl.disable(gl.DEPTH_TEST);
    },
  };
};

// ---- the marbled globe ----

const GLOBE =
  COMMON +
  NOISE +
  `
attribute vec3 aDir;
uniform mat4 uView;
uniform float uTime;
uniform float uLevel;
uniform float uBeat;
varying vec3 vObject;
varying vec3 vNormal;
varying float vBump;
void main() {
  // A few lumps push out of the skin when the music is strong.
  float lump = smoothstep(0.66, 0.86, noise(aDir * 2.3 + vec3(uTime * 0.21, -uTime * 0.16, uTime * 0.12)));
  float bump = lump * smoothstep(0.12, 0.6, uLevel + uBeat * 0.4);
  vBump = bump;
  float r = 1.0 + 0.012 * noise(aDir * 3.0 + uTime * 0.1) + 0.09 * bump + 0.02 * uBeat;
  vObject = aDir;
  vNormal = aDir;
  gl_Position = uView * vec4(aDir * r, 1.0);
}
`;

const MARBLE =
  SHARP +
  COMMON +
  NOISE +
  `
varying vec3 vObject;
varying vec3 vNormal;
varying float vBump;
uniform float uTime;
uniform float uLevel;
uniform float uBass;
void main() {
  float a = uTime * 0.09;
  vec3 p = vec3(vObject.x * cos(a) + vObject.z * sin(a), vObject.y, -vObject.x * sin(a) + vObject.z * cos(a));
  float t = uTime * 0.1;
  vec3 warp = vec3(noise(p * 1.4 + t), noise(p * 1.4 + vec3(5.2, 1.3, 2.8) - t), noise(p * 1.4 + vec3(9.1) + t * 0.7));
  float f = noise(p * 1.3 + warp * (2.2 + 1.2 * uBass) + t);
  // Fine lines that follow the swirl.
  float lines = 0.5 + 0.5 * sin(f * 95.0);
  float loud = smoothstep(0.1, 0.55, uLevel);
  vec3 quiet = mix(vec3(0.26, 0.04, 0.3), vec3(0.6, 0.1, 0.52), f) * (0.82 + 0.3 * lines);
  vec3 bright = mix(vec3(0.2, 0.95, 1.0), vec3(1.0, 0.62, 0.93), smoothstep(0.54, 0.82, f));
  bright = mix(bright, vec3(1.0), smoothstep(0.55, 1.0, lines) * 0.45 * smoothstep(0.35, 0.6, warp.x));
  vec3 color = mix(quiet, bright, loud);
  color = mix(color, mix(vec3(1.0, 0.93, 0.55), vec3(1.0), 0.3 * lines), smoothstep(0.15, 0.7, vBump));
  // The top stays in shadow when it is quiet; the lower rim catches the light.
  float high = vNormal.y;
  float edge = 1.0 - abs(vNormal.z);
  color *= mix(1.0 - 0.75 * smoothstep(0.1, 0.95, high), 1.0, loud);
  color += vec3(0.25, 0.05, 0.3) * edge * edge * edge * smoothstep(0.2, -0.8, high);
  gl_FragColor = vec4(tinted(color, f), 1.0);
}
`;

export const globe: Build = (gl) => {
  const made = program(gl, GLOBE, MARBLE, ["aDir"]);
  if (!made) return null;
  const shell = ball(120, 240);
  const points = buffer(gl, shell.points);
  const order = buffer(gl, shell.order, true);
  return {
    draw(frame: Frame) {
      clear(gl, [0.02, 0, 0.157]);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const tan = lens(2 * Math.atan(1 / (5 * 0.68)) * (180 / Math.PI), frame, 0.75);
      shared(gl, made, frame);
      gl.uniformMatrix4fv(made.at("uView"), false, view(tan, frame.width / frame.height, front.eye, front.right, front.up, front.back));
      feed(gl, points, [3]);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
      gl.drawElements(gl.TRIANGLES, shell.order.length, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.DEPTH_TEST);
    },
  };
};
