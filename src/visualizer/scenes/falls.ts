// Streaks of light that pour down a far wall, turn at the foot of it and fan out towards the viewer.
import { BANDS, buffer, clear, COMMON, DOT, facing, glow, lens, program, shared, SHARP, view, type Build, type Frame } from "./kit";
import { stars } from "./stars";

export interface Fall {
  trails: number;
  /** World units from one side of the lanes to the other. */
  width: number;
  /** How far away the wall stands, and how round its foot is. */
  wall: number;
  bend: number;
  /** How far the lanes snake from side to side. */
  meander: number;
  /** Share of the way travelled each second; negative runs it backwards. */
  speed: number;
  /** Width of a streak in world units, and the size of its head (0 for none). */
  thick: number;
  head: number;
  /** 0 blue to magenta, 1 dim blue that flares warm, 2 red that turns yellow. */
  colours: 0 | 1 | 2;
  /** The camera leans over by this much (radians) and stands to one side. */
  roll: number;
  aside: number;
  /** How much wider the lanes spread by the time they reach the viewer. */
  fan: number;
}

// Tall enough to leave the top of the screen on an upright phone too.
const HEIGHT = 780;
const EYE = 100;
const SEGMENTS = 40;

const PATH =
  COMMON +
  BANDS +
  `
attribute vec4 aTrail; // lane (0 to 1), head start, two random numbers
uniform mat4 uView;
uniform float uTime;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform float uWidth;
uniform float uWall;
uniform float uBend;
uniform float uMeander;
uniform float uSpeed;
uniform float uColours;
uniform float uRoll;
uniform float uAspect;
uniform float uShift;
uniform float uFan;

float whole() { return ${HEIGHT}.0 - uBend + uBend * 1.5707963 + (uWall - uBend - 30.0); }

// Where a lane is after travelling this far from the top of the wall.
vec3 along(float d, float lane) {
  float x = (lane - 0.5) * uWidth;
  x += uMeander * (0.62 * sin(d * 0.028 + lane * 41.0 + sin(lane * 13.0) * 3.0) + 0.38 * sin(d * 0.047 + lane * 17.0))
    * (1.0 + 0.5 * uBass);
  float drop = ${HEIGHT}.0 - uBend;
  float arc = uBend * 1.5707963;
  if (d < drop) return vec3(x, ${HEIGHT}.0 - d, -uWall);
  if (d < drop + arc) {
    float a = (d - drop) / uBend;
    return vec3(x, uBend - uBend * sin(a), -uWall + uBend * (1.0 - cos(a)));
  }
  float z = -uWall + uBend + d - drop - arc;
  // On the floor the lanes part more and more.
  float out01 = clamp((d - drop - arc) / (uWall - uBend), 0.0, 1.0);
  return vec3(x * (1.0 + uFan * out01 * out01 * (3.0 - 2.0 * out01)), 0.0, z);
}

// Onto the screen, with the camera's lean.
vec4 seen(vec3 at) {
  vec4 p = uView * vec4(at, 1.0);
  float w = max(p.w, 0.001);
  vec2 n = vec2(p.x / w * uAspect, p.y / w);
  float c = cos(uRoll);
  float s = sin(uRoll);
  n = vec2(n.x * c - n.y * s, n.x * s + n.y * c);
  n.x += uShift * uAspect;
  return vec4(n.x / uAspect, n.y, 0.0, p.w < 1.0 ? -1.0 : 1.0);
}

vec3 colour(float lane, float one, float two) {
  float heard = band(abs(lane - 0.5) * 30.0);
  vec3 color;
  if (uColours < 0.5) {
    float hue = 0.52 + one * one * 0.3 + step(0.72, two) * 0.08 - uLevel * 0.03;
    float light = 0.3 + 0.3 * two + 0.35 * step(0.93, one) + 0.18 * heard + 0.1 * uLevel;
    color = hsl(fract(hue), 1.0, light);
  } else if (uColours < 1.5) {
    // Quiet: deep blue. Loud: yellows, greens and reds.
    float warm = smoothstep(0.08, 0.42, uLevel);
    float hot = fract(0.93 + one * one * 0.36 + 0.07 * sin(uTime * 0.23) + 0.2 * step(0.9, two));
    float light = mix(0.1 + 0.14 * two, 0.3 + 0.32 * two + 0.25 * step(0.95, two) + 0.2 * heard, warm);
    color = hsl(mix(0.66, hot, smoothstep(0.1, 0.3, uLevel)), 1.0, light);
  } else {
    // Red, warming to yellow; the middle lanes run greener still.
    float warm = smoothstep(0.05, 0.5, uLevel);
    float middle = smoothstep(0.05, 0.0, abs(lane - 0.5));
    float hue = fract(0.992 + one * 0.03 + warm * (0.16 + 0.22 * middle));
    color = hsl(hue, 1.0, 0.16 + 0.34 * two + 0.14 * heard + 0.08 * uLevel);
  }
  return tinted(color, one);
}
`;

const STREAK =
  PATH +
  `
attribute vec2 aPart; // how far back from the head (0 to 1), which edge
uniform float uThick;
uniform vec2 uRes;
uniform float uPx;
varying vec3 vColor;
varying float vAlpha;
varying float vSide;
void main() {
  float one = aTrail.z;
  float two = aTrail.w;
  float lane = aTrail.x;
  float total = whole();
  float len = total * (0.16 + 0.34 * two);
  float head = fract(aTrail.y + uTime * uSpeed * (0.7 + 0.6 * one)) * (total + len);
  float d = clamp(head - aPart.x * len, 0.0, total);
  vec3 at = along(d, lane);
  vec4 p = seen(at);
  vec4 q = seen(along(d + 3.0, lane));
  vec2 ahead = (q.xy - p.xy) * uRes;
  vec2 across = vec2(-ahead.y, ahead.x) / (length(ahead) + 0.00001);
  float depth = max((uView * vec4(at, 1.0)).w, 1.0);
  float half_ = uThick * (0.5 + two) * (1.0 + 0.45 * uLevel + 0.3 * uBeat * step(0.8, one)) * uPx / depth * 0.5;
  float drawn = max(half_, 0.62);
  p.xy += across * aPart.y * drawn * 2.0 / uRes;
  gl_Position = p;
  vColor = colour(lane, one, two);
  // Thinner than a pixel: fainter instead.
  vAlpha = clamp(half_ / 0.62, 0.3, 1.0) * pow(1.0 - aPart.x, 0.7) * (0.75 + 0.25 * uLevel);
  vSide = aPart.y;
}
`;

const STREAK_FRAGMENT =
  SHARP +
  `
varying vec3 vColor;
varying float vAlpha;
varying float vSide;
void main() {
  float a = vAlpha * smoothstep(1.0, 0.25, abs(vSide));
  gl_FragColor = vec4(vColor * a, a);
}
`;

const HEAD =
  PATH +
  `
uniform float uHead;
uniform float uPx;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float total = whole();
  float len = total * (0.16 + 0.34 * aTrail.w);
  float d = fract(aTrail.y + uTime * uSpeed * (0.7 + 0.6 * aTrail.z)) * (total + len);
  vec3 at = along(min(d, total), aTrail.x);
  gl_Position = seen(at);
  float depth = max((uView * vec4(at, 1.0)).w, 1.0);
  gl_PointSize = clamp(uHead * (0.5 + aTrail.w) * (1.0 + 0.45 * uLevel) * uPx / depth, 1.0, 40.0);
  vColor = colour(aTrail.x, aTrail.z, aTrail.w);
  vAlpha = d <= total ? 0.85 : 0.0;
}
`;

export function falls(style: Fall): Build {
  return (gl) => {
    const streak = program(gl, STREAK, STREAK_FRAGMENT, ["aTrail", "aPart"]);
    const head = style.head ? program(gl, HEAD, DOT, ["aTrail"]) : null;
    if (!streak || (style.head && !head)) return null;
    const sky = stars(gl, 350);
    let seed = 31;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const trails: number[][] = [];
    for (let i = 0; i < style.trails; i++) {
      trails.push([(i + random() * 0.9) / style.trails, random(), random(), random()]);
    }
    // Shuffled, so that drawing only the first few still covers the width.
    for (let i = trails.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [trails[i], trails[j]] = [trails[j], trails[i]];
    }
    const per = (SEGMENTS + 1) * 2;
    const vertices = new Float32Array(style.trails * per * 6);
    const order = new Uint16Array(style.trails * SEGMENTS * 6);
    let v = 0;
    let e = 0;
    trails.forEach((trail, t) => {
      for (let s = 0; s <= SEGMENTS; s++) {
        // Closer together near the head, where the bend shows most.
        const back = s / SEGMENTS;
        for (const side of [-1, 1]) vertices.set([...trail, back, side], v++ * 6);
      }
      for (let s = 0; s < SEGMENTS; s++) {
        const a = t * per + s * 2;
        order.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], e);
        e += 6;
      }
    });
    const points = buffer(gl, vertices);
    const elements = buffer(gl, order, true);
    const heads = buffer(gl, new Float32Array(trails.flat()));
    const camera = facing([0, EYE, 0], [0, EYE - 29.8, -100]);

    const setUp = (p: NonNullable<typeof streak>, frame: Frame) => {
      shared(gl, p, frame);
      const aspect = frame.width / frame.height;
      const tan = lens(75, frame, 0.82);
      gl.uniformMatrix4fv(p.at("uView"), false, view(tan, aspect, camera.eye, camera.right, camera.up, camera.back));
      gl.uniform1f(p.at("uWidth"), style.width);
      gl.uniform1f(p.at("uWall"), style.wall);
      gl.uniform1f(p.at("uBend"), style.bend);
      gl.uniform1f(p.at("uMeander"), style.meander);
      gl.uniform1f(p.at("uSpeed"), style.speed);
      gl.uniform1f(p.at("uColours"), style.colours);
      gl.uniform1f(p.at("uRoll"), style.roll);
      gl.uniform1f(p.at("uShift"), style.aside);
      gl.uniform1f(p.at("uFan"), style.fan);
      gl.uniform1f(p.at("uAspect"), aspect);
      gl.uniform1f(p.at("uPx"), frame.height / (2 * tan));
    };

    return {
      draw(frame: Frame) {
        clear(gl, [0, 0, 0]);
        glow(gl);
        sky?.(frame);
        const count = Math.round(style.trails * Math.max(0.45, frame.detail));

        setUp(streak, frame);
        gl.uniform1f(streak.at("uThick"), style.thick);
        gl.bindBuffer(gl.ARRAY_BUFFER, points);
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
        gl.disableVertexAttribArray(2);
        gl.disableVertexAttribArray(3);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
        gl.drawElements(gl.TRIANGLES, count * SEGMENTS * 6, gl.UNSIGNED_SHORT, 0);

        if (head) {
          setUp(head, frame);
          gl.uniform1f(head.at("uHead"), style.head);
          gl.bindBuffer(gl.ARRAY_BUFFER, heads);
          gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
          gl.disableVertexAttribArray(1);
          gl.drawArrays(gl.POINTS, 0, count);
        }
      },
    };
  };
}
