// A twisting tunnel of beaded ribbons seen head on, flowing towards the viewer.
import { BANDS, buffer, clear, COMMON, DOT, facing, feed, glow, lens, program, shared, view, type Build, type Frame } from "./kit";
import { stars } from "./stars";

const STRANDS = 5;
const ROWS = 6;
const LONG = 210;

const VERTEX =
  COMMON +
  BANDS +
  `
attribute vec3 aDot; // strand, row beside it, place along it
uniform mat4 uView;
uniform float uTime;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform float uPx;
uniform float uMax;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float strand = aDot.x;
  float row = aDot.y;
  // 0 is right in front, 1 is the far end; the beads keep coming.
  float d = fract(aDot.z - uTime * 0.018);
  float z = 0.75 * pow(48.0, d);
  // Each strand wanders its own way; the whole tunnel turns as it goes in.
  float swirl = strand * 1.2566 + 3.3 * log(z + 0.3)
    + 1.25 * sin(z * 0.45 + strand * 2.4 + uTime * 0.25)
    + 0.7 * sin(z * 1.1 - strand * 1.3 - uTime * 0.4) + uTime * 0.12;
  float heard = band(d * 15.0 + strand);
  float radius = 1.15 * (1.0 + 0.36 * sin(z * 0.8 + strand * 3.0 + uTime * 0.5)) + 0.45 * heard * heard + 0.12 * uBass;
  float side = (row - 2.5) * 0.021;
  float angle = swirl + side;
  radius += side * 1.6;
  vec2 bend = vec2(sin(z * 0.11 + uTime * 0.21), cos(z * 0.083 + uTime * 0.17) - 1.0) * z * 0.035;
  // The nearest stretch leans off to one side, as if the tunnel were swinging past.
  bend += vec2(cos(uTime * 0.13 + 3.4), sin(uTime * 0.11 + 3.8)) * 0.55 * smoothstep(3.5, 0.8, z);
  vec3 at = vec3(cos(angle) * radius + bend.x, sin(angle) * radius + bend.y, -z);
  vec4 p = uView * vec4(at, 1.0);
  gl_Position = p;
  float depth = max(p.w, 0.001);
  // The middle rows are the fat ones.
  float fat = 1.0 - abs(row - 2.5) * 0.24;
  float size = 0.12 * fat * (0.8 + 0.4 * fract(sin(aDot.z * 711.0 + strand * 31.0) * 437.0)) * (1.0 + 0.55 * uLevel + 0.35 * uBeat * heard) * uPx / depth;
  gl_PointSize = clamp(size, 1.0, uMax);
  // Orange at the heart, then pink, blue, cyan, green and yellow up close.
  float hue = fract(0.15 + 0.98 * d + 0.04 * sin(strand * 2.0) + uLevel * 0.03);
  vec3 color = hsl(hue, 1.0, 0.55);
  color = mix(color, vec3(1.0, 1.0, 0.72), smoothstep(0.5, 0.1, d) * (0.45 + 0.5 * uLevel) * step(abs(row - 2.5), 2.0));
  vColor = tinted(color, d);
  vAlpha = clamp(size, 0.7, 1.0) * (0.66 + 0.3 * uLevel + 0.25 * heard) * mix(0.62, 1.0, smoothstep(0.05, 0.4, d)) * smoothstep(1.0, 0.96, d) * smoothstep(0.0, 0.03, d);
}
`;

export const tunnel: Build = (gl) => {
  const made = program(gl, VERTEX, DOT, ["aDot"]);
  if (!made) return null;
  const sky = stars(gl, 600);
  const data = new Float32Array(STRANDS * ROWS * LONG * 3);
  let n = 0;
  // Far beads first, so the near ones lie over them.
  for (let at = LONG - 1; at >= 0; at--) {
    for (let strand = 0; strand < STRANDS; strand++) {
      for (let row = 0; row < ROWS; row++) data.set([strand, row, (at + strand * 0.13) / LONG], n++ * 3);
    }
  }
  const points = buffer(gl, data);
  const most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
  const camera = facing([0, 0, 0], [0, 0, -1]);
  return {
    draw(frame: Frame) {
      clear(gl, [0, 0, 0]);
      glow(gl);
      sky?.(frame);
      shared(gl, made, frame);
      const tan = lens(75, frame, 0.8);
      gl.uniformMatrix4fv(made.at("uView"), false, view(tan, frame.width / frame.height, camera.eye, camera.right, camera.up, camera.back));
      gl.uniform1f(made.at("uPx"), frame.height / (2 * tan));
      gl.uniform1f(made.at("uMax"), Math.min(most, frame.height * 0.11));
      feed(gl, points, [3]);
      gl.drawArrays(gl.POINTS, 0, data.length / 3);
    },
  };
};
