// A ball bristling with spikes.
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

const near = facing([0, 0, 3.4], [0, 0, 0]);

// ---- the bristling ball ----

const SURFACE = `
uniform float uTime;
uniform float uClock;
uniform float uLevel;
uniform float uMood;
uniform float uBass;
uniform float uBeat;
uniform mat4 uView;
// It faces the same way all along: nothing turns it about an axis.
vec3 turn(vec3 p) {
  const float c = 0.9801;
  const float s = 0.1987;
  return vec3(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}
// How far out the skin is in this direction: lumps that slowly change where they are.
float skin(vec3 dir) {
  float big = noise(dir * 4.6 + vec3(0.0, uClock * 0.3, 0.0));
  float fine = noise(dir * 9.2 - vec3(uClock * 0.23, 0.0, 0.0));
  return 0.8 + big * big * (0.3 + 0.2 * uBass + 0.1 * uBeat) + fine * 0.1 + 0.04 * uMood;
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
  // Mostly dark between the spikes, more so when the music is quiet.
  float loud = smoothstep(0.05, 0.6, uLevel);
  vColor = tinted(shade(dir), dir.y * 0.5 + 0.5) * (0.04 + 0.2 * ridge + 0.2 * limb * limb) * (0.55 + 1.5 * loud);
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
  float loud = smoothstep(0.05, 0.62, uLevel);
  // Short in the quiet; the music drives them out, towards the viewer above all.
  float reach = 0.02 + 0.06 * smoothstep(0.85, 1.1, r) + 0.07 * own * own
    + loud * (0.04 + 0.13 * own * own) + 0.12 * heard * heard * own + 0.05 * uBeat * step(0.75, own);
  vec3 dir = turn(base);
  reach *= 1.0 + 0.3 * max(dir.z, 0.0) * loud;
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
  float facingUs = 0.6 + 0.4 * (1.0 - abs(dir.z));
  vec3 hue = shade(dir);
  vec3 root = hue * (0.14 + 0.4 * ridge);
  // Brighter tones of its own colour with the music, never a white shell.
  vec3 bright = hue / max(max(hue.r, max(hue.g, hue.b)), 0.001);
  vec3 end = mix(mix(hue, bright, loud), vec3(1.0), 0.14 + 0.34 * loud * (0.4 + 0.6 * own)) * (0.75 + 0.4 * ridge + 0.3 * own);
  vColor = tinted(mix(root, end, tip), dir.y * 0.5 + 0.5) * facingUs * (0.34 + 0.98 * loud);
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
      const tan = lens(2 * Math.atan(1 / (near.eye[2] * 0.66)) * (180 / Math.PI), frame, 1.0);
      const aspect = frame.width / frame.height;
      const matrix = view(tan, aspect, near.eye, near.right, near.up, near.back);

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
