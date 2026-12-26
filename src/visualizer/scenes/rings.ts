// Rings of little lights, one inside the other, that ripple with the sound.
import {
  BANDS, buffer, clear, COMMON, DOT, facing, feed, glow, lens, orbit, program, shared, SHARP, view,
  type Build, type Frame, type Vec3,
} from "./kit";
import { stars } from "./stars";

interface Style {
  /**
   * "funnel" keeps yellow in the middle, greens between and blues and purples
   * outside; its rings are an equalizer, rising more the further out. "bloom"
   * flows, and its outer rings break into dots with the music.
   */
  kind: "funnel" | "bloom";
  rings: number;
  dots: number;
  /** World units between one ring and the next. */
  spacing: number;
  /** Hue of the middle ring, and how much it changes ring by ring (0 to 1 is once round). */
  hue: number;
  hueStep: number;
  /** Width of a dot in world units. */
  size: number;
  /** How far the rings bend up and down. */
  wave: number;
  ripple: number;
  twist: number;
  /** How hard the lens bows the picture. */
  bow: number;
  back: Vec3;
  stars: boolean;
}

const VERTEX =
  COMMON +
  BANDS +
  `
attribute vec3 aDot; // ring, place round it, a random number
uniform mat4 uView;
uniform float uClock;
uniform float uLevel;
uniform float uMood;
uniform float uBass;
uniform float uBeat;
uniform float uBloom;
uniform float uCount;
uniform float uSpacing;
uniform float uHue;
uniform float uStep;
uniform float uSize;
uniform float uWave;
uniform float uRipple;
uniform float uTwist;
uniform float uBow;
uniform float uPx;
uniform float uMax;
uniform float uAspect;
varying vec3 vColor;
varying float vAlpha;

// Yellow in the middle, then green, teal, blue, and purple at the edge.
float fromMiddle(float out01) {
  if (out01 < 0.2) return mix(0.14, 0.3, smoothstep(0.06, 0.2, out01));
  if (out01 < 0.34) return mix(0.3, 0.49, (out01 - 0.2) / 0.14);
  if (out01 < 0.5) return mix(0.49, 0.64, (out01 - 0.34) / 0.16);
  return mix(0.64, 0.78, clamp((out01 - 0.5) / 0.2, 0.0, 1.0));
}

void main() {
  float i = aDot.x;
  float out01 = i / uCount;
  float angle = aDot.y * 6.2831853;
  float radius = (i + 1.0) * uSpacing;
  float t = uClock * 1.15;

  // The funnel's heart turns on itself: a tumbling oval.
  float heart = (1.0 - uBloom) * (1.0 - smoothstep(0.03, 0.28, out01));
  radius *= 1.0 + heart * 0.4 * cos(2.0 * (angle - uClock * 0.3 - i * 0.22));

  // The sound, written round the ring.
  float heard = band(out01 * 15.0);
  float fine = sin(angle * 13.0 + t * 1.9 + i * 1.7) * heard
    + 0.5 * sin(angle * 21.0 - t * 2.3 + i * 0.9) * band(out01 * 15.0 + 5.0);
  float bloomY = uRipple * (0.07 * sin(angle * 9.0 + t + i) + fine * (0.35 + 1.1 * uMood)) * (0.35 + out01);

  // The funnel is an equalizer bent into rings: each stretch of a ring stands
  // for a slice of the sound, and rises and falls with it. Neighbours move
  // together, so a ring stays a ring: hardly moving in the middle, most outside.
  float reach = 0.1 + 0.9 * smoothstep(0.04, 0.62, out01);
  float loud = clamp(uLevel * 0.7 + uBass * 0.5, 0.0, 1.0);
  // The slices run there and back, twice round the ring.
  float eq = band(abs(fract(aDot.y * 2.0 + i * 0.037) * 2.0 - 1.0) * 15.0);
  float scallop = abs(sin(angle * 31.0 + i * 1.9 + uClock * 2.7)) - 0.64;
  float tremor = sin(angle * 67.0 - i * 2.7 - uClock * 6.5) * sin(angle * 11.0 + i + uClock * 1.6);
  // On a beat a few short stretches jump higher than the rest.
  float jump = pow(max(0.0, sin(angle * 7.0 + i * 2.4 + uClock * 2.1)), 8.0) * uBeat;
  float funnelY = reach * ((0.2 + 0.9 * loud) * (0.35 + eq) * (1.2 * scallop + 0.6 * tremor) + 1.1 * jump);

  float y = mix(funnelY * uRipple * 0.82, bloomY, uBloom);
  y += heart * radius * 0.5 * sin(angle - uClock * 0.4 - i * 0.3);
  // The bloom's deeper twist: long waves that grow ring by ring and turn as they go.
  float slow = 0.65 * sin(angle * 2.0 + i * uTwist * 0.5 + t * 0.6)
    + 0.35 * sin(angle * 3.0 - i * uTwist * 0.28 - t * 0.85);
  // Mostly away from the eye, so the outer rings crowd together and only the lobes reach out.
  float swell = 0.5 + 1.35 * uMood + 0.25 * uBass;
  y += uWave * (slow + 0.75) * i * out01 * swell;
  // On strong notes a narrow tongue reaches out towards the eye.
  float tongue = pow(max(0.0, cos(angle - t * 0.37 - i * 0.012)), 30.0);
  y -= uWave * tongue * i * out01 * out01 * (1.5 + 3.8 * uMood);

  vec3 at = vec3(cos(angle) * radius, y, sin(angle) * radius);
  vec4 p = uView * vec4(at, 1.0);
  float depth = max(p.w, 0.001);
  // The bowed lens: what is off centre is pushed further out.
  vec2 n = p.xy / depth;
  vec2 q = vec2(n.x * uAspect, n.y) * 0.5;
  p.xy *= 1.0 + uBow * min(dot(q, q), 1.2);
  gl_Position = p;

  // With the music the outer rings of the bloom come apart into dots.
  float dots = uBloom * smoothstep(0.4, 0.85, out01) * smoothstep(0.05, 0.4, uMood);
  float keep = step(fract(aDot.y * 170.0), 0.3);

  float size = uSize * (1.0 + 0.95 * uMood + 0.55 * uBeat * (1.0 - uBloom)) * (1.0 + 1.3 * dots) * uPx / depth;
  gl_PointSize = clamp(size, 1.0, uMax);
  float hue = mix(fromMiddle(out01), uHue + i * uStep + 0.12 * uMood, uBloom);
  // Louder is a brighter tone of the same colour, never white.
  // Deep blues and purples look dim, so they are lifted a little.
  float light = 0.5 + 0.1 * uMood + 0.06 * heard + 0.12 * (1.0 - uBloom) * smoothstep(0.34, 0.6, out01);
  vec3 color = hsl(fract(hue), 1.0, light);
  vColor = tinted(color, fract(out01 * 2.0));
  // The funnel also pulses with each beat, by light and size.
  float glow = mix(0.52 + 0.3 * smoothstep(0.0, 0.45, uMood) + 0.4 * uBeat, 0.62 + 0.55 * smoothstep(0.0, 0.4, uMood), uBloom);
  vAlpha = clamp(size, 0.55, 1.0) * glow * smoothstep(1.0, 6.0, depth) * mix(1.0, keep, dots);
}
`;

/** The camera of a scene: how it stands, and whether it drifts round. */
export interface Camera {
  axes: ReturnType<typeof facing>;
  fov: number;
  need: number;
  /** Radians a second. */
  turn: number;
}

export function rings(style: Style, camera: Camera): Build {
  return (gl) => {
    const made = program(gl, VERTEX, DOT, ["aDot"]);
    if (!made) return null;
    const sky = style.stars ? stars(gl, 700) : null;
    const data = new Float32Array(style.rings * style.dots * 3);
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // Kept in this order so that fewer dots are simply the first ones of each ring.
    for (let ring = 0; ring < style.rings; ring++) {
      for (let dot = 0; dot < style.dots; dot++) data.set([ring, dot / style.dots, random()], (ring * style.dots + dot) * 3);
    }
    const full = buffer(gl, data);
    const half = new Float32Array(style.rings * Math.ceil(style.dots / 2) * 3);
    for (let ring = 0, n = 0; ring < style.rings; ring++) {
      for (let dot = 0; dot < style.dots; dot += 2) half.set([ring, dot / style.dots, random()], n++ * 3);
    }
    const halved = buffer(gl, half);
    const most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];

    return {
      draw(frame: Frame) {
        clear(gl, style.back);
        glow(gl);
        sky?.(frame);
        shared(gl, made, frame);
        const aspect = frame.width / frame.height;
        const tan = lens(camera.fov, frame, camera.need);
        const eye = orbit(camera.axes, frame.time * camera.turn);
        gl.uniformMatrix4fv(made.at("uView"), false, view(tan, aspect, eye.eye, eye.right, eye.up, eye.back));
        gl.uniform1f(made.at("uCount"), style.rings);
        gl.uniform1f(made.at("uSpacing"), style.spacing);
        gl.uniform1f(made.at("uHue"), style.hue);
        gl.uniform1f(made.at("uStep"), style.hueStep);
        gl.uniform1f(made.at("uSize"), style.size * (frame.detail < 1 ? 1.25 : 1));
        gl.uniform1f(made.at("uWave"), style.wave);
        gl.uniform1f(made.at("uRipple"), style.ripple);
        gl.uniform1f(made.at("uTwist"), style.twist);
        gl.uniform1f(made.at("uBloom"), style.kind === "bloom" ? 1 : 0);
        gl.uniform1f(made.at("uBow"), style.bow);
        gl.uniform1f(made.at("uPx"), frame.height / (2 * tan));
        gl.uniform1f(made.at("uMax"), most);
        gl.uniform1f(made.at("uAspect"), aspect);
        const fewer = frame.detail < 0.8;
        feed(gl, fewer ? halved : full, [3]);
        gl.drawArrays(gl.POINTS, 0, (fewer ? half : data).length / 3);
      },
    };
  };
}

// ---- the soft rings: a few bright beads, blurred like a shallow lens ----

const SOFT_VERTEX =
  COMMON +
  BANDS +
  `
attribute vec3 aDot;
uniform mat4 uView;
uniform float uClock;
uniform float uMood;
uniform float uLevel;
uniform float uBass;
uniform float uBeat;
uniform float uPx;
uniform float uMax;
uniform float uFocus;
uniform float uCount;
uniform float uAspect;
varying vec3 vColor;
varying float vAlpha;
varying vec2 vOut;
varying float vLong;
void main() {
  float i = aDot.x;
  float out01 = i / uCount;
  float angle = aDot.y * 6.2831853 + i * 0.13 + uClock * 0.06;
  float radius = (i + 1.0) * 2.3 * pow(1.045, i) * (1.0 + 0.1 * uMood + 0.08 * uBass);
  // The outer rings reach out towards the viewer as the music grows.
  radius *= 1.0 + out01 * out01 * (0.3 * uMood + 0.12 * uBass);
  float heard = band(aDot.y * 16.0);
  float y = 9.0 * out01 * sin(angle * 2.0 + uClock * 0.7 + i * 0.22) * (0.25 + uBass)
    + 14.0 * heard * heard * sin(angle * 5.0 - uClock * 2.0 + i * 0.6) * out01;
  // A wave running outwards through the spiral lifts the dots and drops them.
  float ring = band(out01 * 15.0);
  y += (9.0 * ring + 6.0 * uBass) * sin(i * 0.62 - uClock * 3.4) * (0.2 + out01);
  y += 30.0 * out01 * out01 * out01 * uMood;
  vec3 at = vec3(cos(angle) * radius, y, sin(angle) * radius);
  vec4 p = uView * vec4(at, 1.0);
  gl_Position = p;
  float depth = max(p.w, 0.001);
  vec4 middle = uView * vec4(0.0, y, 0.0, 1.0);
  vec2 away = p.xy / depth - middle.xy / max(middle.w, 0.001);
  away.x *= uAspect;
  vOut = away / (length(away) + 0.0001);
  float blur = clamp(abs(depth - uFocus) / uFocus * 1.7 - 0.05, 0.0, 2.0);
  vLong = 1.0 + (2.2 + 3.0 * uLevel) * smoothstep(0.1, 0.75, out01);
  float size = 1.15 * pow(1.012, i) * (1.0 + 0.5 * uLevel) * uPx / depth;
  float spread = size * vLong + blur * size * 1.2 + blur * uPx * 0.006;
  gl_PointSize = clamp(spread, 1.0, uMax);
  float loud = smoothstep(0.05, 0.55, uLevel);
  float hue = fract(0.52 + i * 0.043 + uMood * 0.12 + aDot.y * 0.12);
  vColor = tinted(hsl(hue, 0.7 + 0.3 * loud, 0.66 + 0.1 * loud), out01);
  vAlpha = (0.22 + 0.85 * uLevel + 0.2 * uBeat) / (1.0 + blur * blur * 0.9) * smoothstep(2.0, 14.0, depth);
}
`;

const SOFT_FRAGMENT =
  SHARP +
  `
varying vec3 vColor;
varying float vAlpha;
varying vec2 vOut;
varying float vLong;
void main() {
  vec2 c = (gl_PointCoord - 0.5) * 2.0;
  c.y = -c.y;
  // Drawn out along the line from the middle, like a short exposure.
  float along = dot(c, vOut);
  float across = dot(c, vec2(-vOut.y, vOut.x)) * vLong;
  float d = length(vec2(along, across));
  float a = smoothstep(1.0, 0.1, d) * vAlpha;
  if (vLong <= 1.01) a = smoothstep(1.0, 0.6, d) * vAlpha;
  if (a < 0.004) discard;
  float shine = 0.55 * smoothstep(0.7, 0.0, length(c - vec2(-0.25, 0.3)));
  gl_FragColor = vec4((vColor + shine) * a, a);
}
`;

export function softRings(count: number, dots: number, camera: Camera): Build {
  return (gl) => {
    const made = program(gl, SOFT_VERTEX, SOFT_FRAGMENT, ["aDot"]);
    if (!made) return null;
    const data = new Float32Array(count * dots * 3);
    let seed = 23;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let ring = 0; ring < count; ring++) {
      for (let dot = 0; dot < dots; dot++) data.set([ring, dot / dots, random()], (ring * dots + dot) * 3);
    }
    const points = buffer(gl, data);
    const most = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1];
    return {
      draw(frame: Frame) {
        clear(gl, [0.043, 0.043, 0.043]);
        glow(gl);
        shared(gl, made, frame);
        const tan = lens(camera.fov, frame, camera.need);
        const eye = orbit(camera.axes, frame.time * camera.turn);
        const aspect = frame.width / frame.height;
        gl.uniformMatrix4fv(made.at("uView"), false, view(tan, aspect, eye.eye, eye.right, eye.up, eye.back));
        gl.uniform1f(made.at("uPx"), frame.height / (2 * tan));
        gl.uniform1f(made.at("uMax"), Math.min(most, frame.height * 0.14));
        gl.uniform1f(made.at("uFocus"), Math.hypot(...eye.eye));
        gl.uniform1f(made.at("uCount"), count);
        gl.uniform1f(made.at("uAspect"), aspect);
        feed(gl, points, [3]);
        gl.drawArrays(gl.POINTS, 0, data.length / 3);
      },
    };
  };
}
