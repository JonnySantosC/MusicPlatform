// A tunnel the viewer is always moving into: eight ribbons of round beads coil
// towards its far end, the whole of it slowly circling, with specks flying past.
import { BANDS, buffer, clear, COMMON, DOT, facing, feed, lens, program, shared, SHARP, view, type Build, type Frame } from "./kit";

const RIBBONS = 8;
const BEADS = 300;
const SPECKS = 900;
/** Share of the tunnel's length a bead travels each second. */
const SPEED = 0.028;

// Where the far end sits on the screen: it wanders round in a slow circle.
const DRIFT = `
vec2 drift(float t) {
  return vec2(cos(t * 0.23), sin(t * 0.17)) * 0.13;
}
`;

const VERTEX =
  COMMON +
  BANDS +
  DRIFT +
  `
attribute vec2 aBead; // ribbon, place along it (0 to 1, the bead's own for life)
uniform mat4 uView;
uniform float uClock;
uniform float uTime;
uniform float uLevel;
uniform float uMood;
uniform float uBass;
uniform float uPx;
uniform float uMax;
uniform float uAspect;
uniform mediump float uPass;
varying vec3 vColor;
varying vec3 vCore;
varying float vAlpha;
varying vec2 vShake;

const float TAU = 6.2831853;

// Yellow at the far end, then orange, pink, purple, blue, and green up close.
float ring(float d) {
  if (d > 0.76) return mix(0.075, 0.15, clamp((d - 0.76) / 0.12, 0.0, 1.0));
  if (d > 0.64) return mix(-0.08, 0.075, (d - 0.64) / 0.12);
  if (d > 0.52) return mix(-0.22, -0.08, (d - 0.52) / 0.12);
  if (d > 0.38) return mix(-0.39, -0.22, (d - 0.38) / 0.14);
  return mix(-0.7, -0.39, clamp((d - 0.2) / 0.18, 0.0, 1.0));
}

void main() {
  float ribbon = aBead.x;
  float own = aBead.y;
  // 0 is right in front, 1 is the far end; every bead keeps coming.
  float d = fract(own - uClock * ${SPEED});
  float z = 0.75 * pow(48.0, d);
  // Long easy bends that belong to the bead, so they travel towards the viewer with it.
  // The ribbons are not evenly spread: some run side by side, then part again.
  float k = own * TAU;
  float swirl = ribbon * TAU / ${RIBBONS}.0 + 0.55 * sin(ribbon * 2.3) + 2.05 * log(z + 0.25) + uClock * 0.11
    + 0.34 * sin(k * 2.0 + ribbon * 2.4) + 0.17 * sin(k * 5.0 - ribbon * 1.3);
  float radius = 1.12 * (1.0 + 0.2 * sin(k * 3.0 + ribbon * 3.0) + 0.07 * sin(k * 8.0 + ribbon * 1.7));
  radius *= 1.0 + 0.035 * uBass * sin(k * 6.0 + uClock * 6.0);
  vec2 bend = vec2(sin(z * 0.11 + uClock * 0.21), cos(z * 0.083 + uClock * 0.17) - 1.0) * z * 0.03;
  vec3 at = vec3(cos(swirl) * radius + bend.x, sin(swirl) * radius + bend.y, -z);
  vec4 p = uView * vec4(at, 1.0);
  p.xy += drift(uClock) * vec2(1.0 / max(uAspect, 1.0), 1.0) * p.w;
  gl_Position = p;
  float depth = max(p.w, 0.001);
  float heard = band(d * 15.0 + ribbon);
  // The far coils are drawn a little fat, so the middle reads as a bright knot.
  float size = 0.11 * (1.0 + 0.32 * uMood + 0.2 * heard) * (1.0 + 0.9 * smoothstep(0.55, 0.95, d)) * uPx / depth;
  gl_PointSize = clamp(size, 1.5, uMax);

  float hue = fract(ring(d) + 0.02 * sin(ribbon * 2.0));
  // With music the ribbon glows whiter the nearer it comes.
  float close = smoothstep(0.62, 0.18, d);
  float glare = smoothstep(0.1, 0.6, uLevel) * close;
  vec3 skin = mix(hsl(hue, 1.0, 0.52 + 0.1 * uMood), vec3(1.0, 1.0, 0.88), glare * 0.72);
  // The dots down the middle keep their colour.
  vec3 heart = hsl(fract(hue - 0.055), 1.0, 0.44 + 0.08 * heard);
  vColor = tinted(skin, d);
  vCore = tinted(heart, d);
  // Only every third bead carries a dot, so the dots read as a string of their own.
  // They are drawn after all the beads, or the next bead would cover them.
  if (uPass > 0.5) {
    gl_PointSize = clamp(size * 0.52, 1.0, uMax);
    if (mod(floor(own * ${BEADS}.0), 3.0) > 0.5) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
  }
  vShake = vec2(sin(uTime * 31.0 + own * 517.0), cos(uTime * 27.0 + own * 331.0)) * 0.13 * smoothstep(0.08, 0.55, uLevel);
  vAlpha = (0.78 + 0.18 * uMood) * smoothstep(1.0, 0.97, d) * smoothstep(0.0, 0.025, d);
}
`;

const FRAGMENT =
  SHARP +
  `
varying vec3 vColor;
varying vec3 vCore;
varying float vAlpha;
varying vec2 vShake;
uniform mediump float uPass;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  if (uPass > 0.5) {
    float spot = smoothstep(1.0, 0.7, length(c - vShake)) * min(1.0, vAlpha * 1.2);
    if (spot < 0.02) discard;
    gl_FragColor = vec4(vCore * spot, spot);
    return;
  }
  float edge = length(c);
  float a = smoothstep(1.0, 0.86, edge) * vAlpha;
  if (a < 0.02) discard;
  // A slightly deeper rim keeps one bead telling from the next.
  gl_FragColor = vec4(vColor * (1.0 - 0.18 * smoothstep(0.6, 0.95, edge)) * a, a);
}
`;

// Specks in the dark, coming at the viewer out of the far end.
const SPECK_VERTEX =
  DRIFT +
  `
attribute vec4 aSpeck; // across, up, how far, a random number
uniform mat4 uView;
uniform float uClock;
uniform float uLevel;
uniform float uBeat;
uniform float uPx;
uniform float uAspect;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = fract(aSpeck.z - uClock * 0.045);
  float z = 0.6 + 26.0 * d;
  vec4 p = uView * vec4(aSpeck.xy * 11.0, -z, 1.0);
  p.xy += drift(uClock) * vec2(1.0 / max(uAspect, 1.0), 1.0) * p.w;
  gl_Position = p;
  gl_PointSize = clamp((0.022 + 0.05 * aSpeck.w * aSpeck.w) * (1.0 + 0.5 * uBeat) * uPx / max(p.w, 0.001), 1.0, 9.0);
  vColor = mix(vec3(0.45, 0.75, 1.0), vec3(0.55, 1.0, 0.72), aSpeck.w);
  vAlpha = (0.45 + 0.55 * uLevel) * smoothstep(1.0, 0.8, d) * (0.35 + 0.65 * aSpeck.w);
}
`;

export const tunnel: Build = (gl) => {
  const made = program(gl, VERTEX, FRAGMENT, ["aBead"]);
  const specks = program(gl, SPECK_VERTEX, DOT, ["aSpeck"]);
  if (!made || !specks) return null;
  const total = RIBBONS * BEADS;
  const data = new Float32Array(total * 2);
  let n = 0;
  // Kept from the far end to the near one, so that near beads can be drawn last.
  for (let at = BEADS - 1; at >= 0; at--) {
    for (let ribbon = RIBBONS - 1; ribbon >= 0; ribbon--) data.set([ribbon, (at * RIBBONS + ribbon) / total], n++ * 2);
  }
  const beads = buffer(gl, data);
  const field = new Float32Array(SPECKS * 4);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < SPECKS; i++) field.set([random() * 2 - 1, random() * 2 - 1, random(), random()], i * 4);
  const sky = buffer(gl, field);
  const most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
  const camera = facing([0, 0, 0], [0, 0, -1]);
  return {
    draw(frame: Frame) {
      clear(gl, [0, 0, 0]);
      const aspect = frame.width / frame.height;
      const tan = lens(75, frame, 0.85);
      const matrix = view(tan, aspect, camera.eye, camera.right, camera.up, camera.back);
      const px = frame.height / (2 * tan);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      shared(gl, specks, frame);
      gl.uniformMatrix4fv(specks.at("uView"), false, matrix);
      gl.uniform1f(specks.at("uPx"), px);
      gl.uniform1f(specks.at("uAspect"), aspect);
      feed(gl, sky, [4]);
      gl.drawArrays(gl.POINTS, 0, Math.round(SPECKS * Math.max(0.4, frame.detail)));

      // Beads cover what is behind them rather than adding to it.
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      shared(gl, made, frame);
      gl.uniformMatrix4fv(made.at("uView"), false, matrix);
      gl.uniform1f(made.at("uPx"), px);
      gl.uniform1f(made.at("uMax"), Math.min(most, frame.height * 0.13));
      gl.uniform1f(made.at("uAspect"), aspect);
      feed(gl, beads, [2]);
      // Beads that have just wrapped to the far end go first, so the order stays far to near.
      const shift = (frame.clock * SPEED) % 1;
      const split = Math.max(0, total - Math.ceil(shift * total));
      for (const pass of [0, 1]) {
        gl.uniform1f(made.at("uPass"), pass);
        gl.drawArrays(gl.POINTS, split, total - split);
        gl.drawArrays(gl.POINTS, 0, split);
      }
    },
  };
};
