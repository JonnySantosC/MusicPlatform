// The faint field of stars behind some scenes.
import { buffer, DOT, feed, program, shared, type Frame } from "./kit";

const VERTEX = `
attribute vec4 aStar;
uniform float uTime;
uniform float uLevel;
uniform float uBeat;
uniform vec2 uRes;
varying vec3 vColor;
varying float vAlpha;
void main() {
  gl_Position = vec4(aStar.xy, 0.0, 1.0);
  float twinkle = 0.6 + 0.4 * sin(uTime * (0.6 + aStar.z * 2.2) + aStar.w * 40.0);
  gl_PointSize = max(1.0, (0.8 + aStar.z * aStar.z * 2.4 * (1.0 + uBeat)) * uRes.y / 900.0);
  vColor = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.85, 0.75), aStar.w);
  // Barely there in silence, lit up by the music.
  vAlpha = (0.12 + 0.75 * uLevel + 0.2 * uBeat) * twinkle * (0.3 + 0.7 * aStar.z);
}
`;

export function stars(gl: WebGLRenderingContext, count = 500) {
  const made = program(gl, VERTEX, DOT, ["aStar"]);
  if (!made) return null;
  const data = new Float32Array(count * 4);
  // The same sky every time.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) data.set([random() * 2 - 1, random() * 2 - 1, random(), random()], i * 4);
  const points = buffer(gl, data);
  return (frame: Frame) => {
    shared(gl, made, frame);
    feed(gl, points, [4]);
    gl.drawArrays(gl.POINTS, 0, Math.round(count * Math.max(0.4, frame.detail)));
  };
}
