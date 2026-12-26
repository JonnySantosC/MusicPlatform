// What every scene is drawn with: a program, buffers, a camera and colours.
import type { Color } from "../colors";

/** One moment of the music and the screen, handed to a scene to draw. */
export interface Frame {
  /** Seconds, running faster while the music is loud. */
  time: number;
  /** Seconds at an even pace. */
  clock: number;
  /** The loudness taken slowly, 0 to 1. */
  mood: number;
  /** 0 to 1. */
  level: number;
  bass: number;
  /** Jumps to 1 on a beat and falls away. */
  beat: number;
  /** Sixteen slices of the sound from low to high, 0 to 1. */
  bands: Float32Array;
  width: number;
  height: number;
  /** 1 on a quick device; less means fewer dots and lines. */
  detail: number;
  /** 0 behind the app, 1 in full screen, and the steps between. */
  full: number;
  /** A colour set chosen instead of the scene's own. */
  tint: [Color, Color] | null;
}

export interface Drawer {
  draw(frame: Frame): void;
}

export type Build = (gl: WebGLRenderingContext) => Drawer | null;

export type Vec3 = [number, number, number];
export type Mat4 = Float32Array;

/** GLSL shared by the scenes: colour wheels, the chosen tint and smooth noise. */
export const COMMON = `
uniform float uTint;
uniform vec3 uA;
uniform vec3 uB;
vec3 hsl(float h, float s, float l) {
  vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
  return l + s * (rgb - 0.5) * (1.0 - abs(2.0 * l - 1.0));
}
// With a colour set chosen, keep how bright the colour was and take the hue from the set.
vec3 tinted(vec3 c, float k) {
  if (uTint < 0.5) return c;
  float v = max(c.r, max(c.g, c.b));
  float w = min(c.r, min(c.g, c.b));
  return mix(mix(uA, uB, clamp(k, 0.0, 1.0)) * v, vec3(v), w / (v + 0.001) * 0.6);
}
`;

/** Fragment shaders need to be told how exact to be. */
export const SHARP = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

/** The sixteen slices of the sound, read smoothly. For vertex shaders. */
export const BANDS = `
uniform float uBands[16];
float band(float k) {
  float x = mod(k, 16.0);
  float i = floor(x);
  return mix(uBands[int(i)], uBands[int(mod(i + 1.0, 16.0))], x - i);
}
`;

export const NOISE = `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
`;

/** A round, soft dot. */
export const DOT =
  SHARP +
  `
varying vec3 vColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.55, d) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * a, a);
}
`;

export function program(gl: WebGLRenderingContext, vertex: string, fragment: string, attributes: string[]) {
  const linked = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn("Visualizer shader:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      gl.deleteProgram(linked);
      return null;
    }
    gl.attachShader(linked, shader);
    gl.deleteShader(shader); // freed together with the program
  }
  attributes.forEach((name, i) => gl.bindAttribLocation(linked, i, name));
  gl.linkProgram(linked);
  if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) {
    console.warn("Visualizer program:", gl.getProgramInfoLog(linked));
    gl.deleteProgram(linked);
    return null;
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  const at = (name: string) => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(linked, name));
    return places.get(name)!;
  };
  return { linked, at };
}

export type Program = NonNullable<ReturnType<typeof program>>;

export function buffer(gl: WebGLRenderingContext, data: Float32Array | Uint16Array, elements = false) {
  const made = gl.createBuffer()!;
  const target = elements ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
  gl.bindBuffer(target, made);
  gl.bufferData(target, data, gl.STATIC_DRAW);
  return made;
}

/** Points the first attributes at one buffer of floats, `sizes` values each. */
export function feed(gl: WebGLRenderingContext, from: WebGLBuffer, sizes: number[]) {
  gl.bindBuffer(gl.ARRAY_BUFFER, from);
  const stride = sizes.reduce((sum, n) => sum + n, 0) * 4;
  let offset = 0;
  for (let i = 0; i < 4; i++) {
    if (i < sizes.length) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, sizes[i], gl.FLOAT, false, stride, offset);
      offset += sizes[i] * 4;
    } else gl.disableVertexAttribArray(i);
  }
}

const PLAIN: [Vec3, Vec3] = [
  [1, 1, 1],
  [1, 1, 1],
];

/** The uniforms every scene has. */
export function shared(gl: WebGLRenderingContext, p: Program, frame: Frame) {
  gl.useProgram(p.linked);
  gl.uniform1f(p.at("uTime"), frame.time);
  gl.uniform1f(p.at("uClock"), frame.clock);
  gl.uniform1f(p.at("uMood"), frame.mood);
  gl.uniform1f(p.at("uLevel"), frame.level);
  gl.uniform1f(p.at("uBass"), frame.bass);
  gl.uniform1f(p.at("uBeat"), frame.beat);
  gl.uniform1fv(p.at("uBands[0]"), frame.bands);
  gl.uniform2f(p.at("uRes"), frame.width, frame.height);
  const [a, b] = frame.tint ?? PLAIN;
  gl.uniform1f(p.at("uTint"), frame.tint ? 1 : 0);
  gl.uniform3f(p.at("uA"), a[0], a[1], a[2]);
  gl.uniform3f(p.at("uB"), b[0], b[1], b[2]);
}

export function clear(gl: WebGLRenderingContext, [r, g, b]: Vec3) {
  gl.clearColor(r, g, b, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
}

/** Light adds to light, as glowing things do. */
export function glow(gl: WebGLRenderingContext) {
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
}

/**
 * The lens for this screen. The scenes were composed on a wide one: an upright
 * phone takes a wider lens, so more of the picture stays in view. `need` is the
 * width the subject wants, as a share of the height.
 */
export function lens(fovDeg: number, frame: Frame, need: number) {
  const aspect = frame.width / Math.max(1, frame.height);
  // A touch further away while it sits behind the app.
  return Math.tan((fovDeg * Math.PI) / 360) * Math.max(1, need / aspect) * (1.08 - 0.08 * frame.full);
}

/** A perspective view from `eye`, its axes given as the camera's right, up and back. */
export function view(tan: number, aspect: number, eye: Vec3, right: Vec3, up: Vec3, back: Vec3): Mat4 {
  const near = 0.5;
  const far = 4000;
  const sx = 1 / (tan * aspect);
  const sy = 1 / tan;
  const a = -(far + near) / (far - near);
  const b = (-2 * far * near) / (far - near);
  const dot = (v: Vec3) => v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2];
  // Column by column, as WebGL wants it: projection times the camera's inverse.
  return new Float32Array([
    sx * right[0], sy * up[0], a * back[0], -back[0],
    sx * right[1], sy * up[1], a * back[1], -back[1],
    sx * right[2], sy * up[2], a * back[2], -back[2],
    -sx * dot(right), -sy * dot(up), b - a * dot(back), dot(back),
  ]);
}

const length = (v: Vec3) => Math.hypot(v[0], v[1], v[2]) || 1;
const unit = (v: Vec3): Vec3 => [v[0] / length(v), v[1] / length(v), v[2] / length(v)];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The camera's axes when it stands at `eye` and faces `target`. */
export function facing(eye: Vec3, target: Vec3, top: Vec3 = [0, 1, 0]) {
  const back = unit([eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]]);
  const right = unit(cross(top, back));
  return { eye, right, up: cross(back, right), back };
}

/** Turns a camera about the upright axis, as a slow orbit does. */
export function orbit(camera: ReturnType<typeof facing>, angle: number) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const turn = ([x, y, z]: Vec3): Vec3 => [x * c + z * s, y, -x * s + z * c];
  return { eye: turn(camera.eye), right: turn(camera.right), up: turn(camera.up), back: turn(camera.back) };
}
