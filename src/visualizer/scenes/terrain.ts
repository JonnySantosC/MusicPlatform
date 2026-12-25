// A net of fine triangles stretched over slow hills; the low ground falls away into black.
import { BANDS, buffer, clear, COMMON, facing, feed, glow, lens, NOISE, program, shared, SHARP, view, type Build, type Frame } from "./kit";

const ACROSS = 92;
const DEEP = 76;

const VERTEX =
  COMMON +
  BANDS +
  NOISE +
  `
attribute vec2 aGround;
uniform mat4 uView;
uniform float uTime;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform float uPoint;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 g = aGround;
  float t = uTime * 0.2;
  float h = noise(vec3(g.x * 0.3, g.y * 0.3 - t * 0.35, t * 0.6)) * 0.75
    + noise(vec3(g.x * 0.72 + 4.0, g.y * 0.72, t)) * 0.25 - 0.5;
  float heard = band(abs(g.x) * 0.8 + abs(g.y) * 0.4);
  float land = max(h, -0.03);
  float y = land * (6.0 + 2.6 * uLevel + 1.4 * uBass) + heard * heard * 0.55 * smoothstep(0.0, 0.15, h) + uBeat * 0.12;
  vec4 p = uView * vec4(g.x, y, g.y, 1.0);
  gl_Position = p;
  gl_PointSize = uPoint;
  // Gold on the crests, then green, cyan, blue and violet out towards the edges; all of it turning slowly.
  float away = length(g - vec2(0.0, 1.0)) / 17.0;
  float hue = fract(0.02 + away * 0.62 + h * 0.28 + uTime * 0.016 + uLevel * 0.05);
  vec3 color = hsl(hue, 0.85, 0.6);
  vColor = tinted(color, away);
  float far = smoothstep(54.0, 28.0, p.w);
  vAlpha = smoothstep(-0.015, 0.075, h) * far * (0.85 + 0.3 * uLevel + 0.25 * heard);
}
`;

const FRAGMENT =
  SHARP +
  `
varying vec3 vColor;
varying float vAlpha;
uniform float uWhite;
void main() {
  if (vAlpha < 0.004) discard;
  vec3 color = mix(vColor, vec3(1.0), uWhite);
  gl_FragColor = vec4(color * vAlpha, vAlpha);
}
`;

export const terrain: Build = (gl) => {
  const made = program(gl, VERTEX, FRAGMENT, ["aGround"]);
  if (!made) return null;
  const columns = ACROSS + 1;
  const ground = new Float32Array(columns * (DEEP + 1) * 2);
  let n = 0;
  for (let z = 0; z <= DEEP; z++) {
    for (let x = 0; x <= ACROSS; x++) {
      // Every other row sits half a step over, so the net is of even triangles.
      ground.set([((x + (z % 2) * 0.5) / ACROSS - 0.5) * 44, (z / DEEP - 0.72) * 34], n++ * 2);
    }
  }
  const lines: number[] = [];
  for (let z = 0; z <= DEEP; z++) {
    for (let x = 0; x <= ACROSS; x++) {
      const a = z * columns + x;
      if (x < ACROSS) lines.push(a, a + 1);
      if (z < DEEP) {
        lines.push(a, a + columns);
        const side = z % 2 ? 1 : -1;
        if (x + side >= 0 && x + side <= ACROSS) lines.push(a, a + columns + side);
      }
    }
  }
  const points = buffer(gl, ground);
  const order = buffer(gl, new Uint16Array(lines), true);
  return {
    draw(frame: Frame) {
      clear(gl, [0, 0, 0]);
      glow(gl);
      shared(gl, made, frame);
      // The eye drifts slowly in and out and from side to side.
      const near = 1 + 0.11 * Math.sin((frame.time * Math.PI * 2) / 25.5);
      const pan = Math.sin((frame.time * Math.PI * 2) / 31) * 1.1;
      const camera = facing([pan, 13.5 * near, 6.5 * near], [pan * 0.4, 0, -1.2]);
      const tan = lens(75, frame, 0.9);
      gl.uniformMatrix4fv(made.at("uView"), false, view(tan, frame.width / frame.height, camera.eye, camera.right, camera.up, camera.back));
      gl.uniform1f(made.at("uPoint"), Math.max(1, frame.height / 400));
      feed(gl, points, [2]);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
      gl.uniform1f(made.at("uWhite"), 0);
      gl.drawElements(gl.LINES, lines.length, gl.UNSIGNED_SHORT, 0);
      // Bright pinpricks where the lines meet.
      gl.uniform1f(made.at("uWhite"), 0.6);
      gl.drawArrays(gl.POINTS, 0, ground.length / 2);
    },
  };
};
