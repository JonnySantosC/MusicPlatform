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
  /**
   * 0 calm blues that brighten with the music, the outer lanes most of all;
   * 1 dim blue that breaks into a quick rainbow; 2 red, with teal in the middle
   * and orange at the sides when loud; 3 blues that glide between tones.
   */
  colours: 0 | 1 | 2 | 3;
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
uniform float uClock;
uniform float uMood;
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

// Calm styles pour at an even pace; the lively ones hurry with the music.
float travel(float own) {
  float t = uColours > 0.5 && uColours < 2.5 ? uTime : uClock;
  return t * uSpeed * (0.7 + 0.6 * own);
}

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

// How far a lane is towards the sides: 0 in the middle, 1 at the very edge.
float outer(float lane) { return clamp(abs(lane - 0.5) * 2.0, 0.0, 1.0); }

vec3 colour(float lane, float one, float two) {
  float side = outer(lane);
  float heard = band(side * 15.0);
  vec3 color;
  if (uColours < 0.5) {
    // Calm: dull blues and violets in quiet; the music lights them, the sides most.
    float lit = smoothstep(0.04, 0.5, uMood) * (0.55 + 0.45 * heard);
    float hue = two > 0.84 ? 0.83 : one > 0.5 ? 0.505 + 0.04 * two : 0.62 + one * 0.22;
    float dull = 0.17 + 0.17 * two + 0.14 * step(0.93, one);
    float gain = lit * (0.16 + 0.42 * smoothstep(0.15, 0.85, side));
    color = hsl(hue, 1.0, min(dull + gain, 0.86));
  } else if (uColours < 1.5) {
    // Quiet: faint deep blue. Music: a rainbow whose strands flip on the beat.
    float loud = smoothstep(0.05, 0.3, uLevel);
    float hue = side < 0.14 ? 0.49
      : side < 0.4 ? 0.15
      : fract(0.3 + one * 0.55 + side * 0.35);
    hue += 0.05 * sin(uTime * 1.7 + lane * 23.0);
    // Some strands jump to another colour as the beat lands, others with their own note.
    float kick = smoothstep(0.22, 0.6, uBeat * (0.55 + two));
    float note = smoothstep(0.42, 0.66, band(lane * 15.0 + one * 3.0));
    if (side < 0.14) hue = mix(hue, 0.9, kick * step(0.55, one));
    else if (side < 0.4) hue = mix(hue, two > 0.5 ? 0.78 : 0.92, max(kick * step(0.45, one), note * step(0.6, two)));
    else hue += 0.34 * kick * step(0.6, one) + 0.18 * note;
    float light = 0.4 + 0.16 * two + 0.1 * uBeat + 0.22 * step(0.95, two);
    color = mix(hsl(0.66, 1.0, 0.09 + 0.1 * two), hsl(fract(hue), 1.0, light), loud);
  } else if (uColours < 2.5) {
    // Red. With the music a few teal strands run down the middle, then yellow,
    // and the sides turn orange and red.
    // An upright screen shows only the middle lanes, so the bands draw in to fit it.
    side = clamp(side / clamp(uAspect / 1.4, 0.4, 1.0), 0.0, 1.0);
    float loud = smoothstep(0.05, 0.42, uLevel);
    float teal = smoothstep(0.015, -0.015, side - (0.05 + 0.1 * band(3.0 + one * 4.0)) - 0.03 * one);
    float orange = smoothstep(0.34, 0.6, side + 0.16 * (two - 0.5) - 0.2 * (heard - 0.3));
    // Red is counted just below nought, so that warming to orange and yellow takes the short way round.
    float hot = mix(0.14 - 0.03 * one, two > 0.55 ? -0.005 : 0.065, orange);
    hot = mix(hot, 0.48, teal);
    float hue = mix(one * 0.025 - 0.008, hot, loud);
    color = hsl(fract(hue), 1.0, 0.16 + 0.3 * two + 0.08 * loud + 0.12 * heard + 0.14 * teal * loud);
  } else {
    // Blues that never flash: the middle swells brighter and dims again, the
    // sides drift to a neighbouring tone, both gliding with the music.
    float middle = 1.0 - smoothstep(0.1, 0.55, side);
    float wave = 0.5 + 0.5 * sin(uClock * 1.1 + one * 21.0 + lane * 9.0);
    float hue = two > 0.84 ? 0.8 : one > 0.66 ? 0.53 : 0.63 + one * 0.08;
    float shift = smoothstep(0.03, 0.45, uMood) * smoothstep(0.25, 0.85, side)
      * (0.55 + 0.45 * sin(uClock * 0.6 + two * 6.28 + lane * 4.0));
    // Blue turns purple and no further.
    hue = min(hue + 0.16 * shift, 0.8);
    float light = 0.27 + 0.2 * two + 0.1 * step(0.93, one)
      + middle * wave * (0.08 + 0.42 * smoothstep(0.03, 0.5, uMood))
      + (1.0 - middle) * 0.1 * wave * uMood;
    color = hsl(fract(hue), 1.0, min(light, 0.84));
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
  float head = fract(aTrail.y + travel(one)) * (total + len);
  float d = clamp(head - aPart.x * len, 0.0, total);
  vec3 at = along(d, lane);
  vec4 p = seen(at);
  vec4 q = seen(along(d + 3.0, lane));
  vec2 ahead = (q.xy - p.xy) * uRes;
  vec2 across = vec2(-ahead.y, ahead.x) / (length(ahead) + 0.00001);
  float depth = max((uView * vec4(at, 1.0)).w, 1.0);
  float flash = uColours > 0.5 && uColours < 2.5 ? 1.0 : 0.0;
  float swell = mix(0.3 * uMood, 0.45 * uLevel + 0.3 * uBeat * step(0.8, one), flash);
  float half_ = uThick * (0.5 + two) * (1.0 + swell) * uPx / depth * 0.5;
  float drawn = max(half_, 0.62);
  p.xy += across * aPart.y * drawn * 2.0 / uRes;
  gl_Position = p;
  vColor = colour(lane, one, two);
  // Thinner than a pixel: fainter instead.
  // Calm: the outer lanes start dull and come up with the music.
  float dim = uColours < 0.5 ? mix(1.0 - 0.45 * smoothstep(0.15, 0.85, outer(lane)), 1.0, smoothstep(0.04, 0.45, uMood)) : 1.0;
  vAlpha = clamp(half_ / 0.62, 0.3, 1.0) * pow(1.0 - aPart.x, 0.7) * (0.75 + 0.25 * mix(uMood, uLevel, flash)) * dim;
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
  float d = fract(aTrail.y + travel(aTrail.z)) * (total + len);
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
