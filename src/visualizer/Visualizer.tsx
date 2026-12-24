import { useEffect, useRef } from "react";
import { getAudioLevel, subscribeAudioLevel } from "../monkey-background/renderer/audioLevelBridge";
import { fragmentFor, VERTEX } from "./shader";
import { paletteAt, STRENGTH, type ColorChoice, type Intensity, type Scene } from "./options";
import { judge, startMotion, startPace, step } from "./motion";
import type { Color } from "./colors";

interface Props {
  /** Colours taken from the cover picture. */
  colors: [Color, Color];
  scene: Scene;
  colorChoice: ColorChoice;
  intensity: Intensity;
  isPlaying: boolean;
  react: boolean;
  /** Full screen: brighter, busier and more reactive. */
  full: boolean;
  onUnavailable: () => void;
}

function createProgram(gl: WebGLRenderingContext, fragment: string) {
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn("Visualizer shader:", gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      gl.deleteProgram(program);
      return null;
    }
    gl.attachShader(program, shader);
    gl.deleteShader(shader); // freed together with the program
  }
  gl.bindAttribLocation(program, 0, "position");
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;
  gl.deleteProgram(program);
  return null;
}

const UNIFORMS = ["Resolution", "Center", "Time", "Flow", "Spin", "Level", "Bass", "Beat", "Full", "ColorA", "ColorB"];

interface Ready {
  program: WebGLProgram;
  at: Record<string, WebGLUniformLocation | null>;
}

export function Visualizer(props: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Read through a ref so a new song or setting never restarts the animation.
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      powerPreference: "low-power",
    });
    if (!gl) {
      live.current.onUnavailable();
      return;
    }

    // Each scene is built the first time it is shown, then kept.
    let built = new Map<Scene, Ready | null>();
    const build = (scene: Scene) => {
      let ready = built.get(scene);
      if (ready === undefined) {
        const program = createProgram(gl, fragmentFor(scene));
        ready = program ? { program, at: Object.fromEntries(UNIFORMS.map((n) => [n, gl.getUniformLocation(program, `u${n}`)])) } : null;
        built.set(scene, ready);
      }
      return ready;
    };
    const setUp = () => {
      built = new Map();
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      return Boolean(build("spiral"));
    };
    if (!setUp()) {
      live.current.onUnavailable();
      return;
    }

    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // Keeps the audio analysis running while this is on screen.
    const unsubscribe = subscribeAudioLevel(() => {});
    const pointer = { x: 0, y: 0 };
    const center = { x: 0, y: 0 };
    const onPointer = (e: PointerEvent) => {
      pointer.x = e.clientX / window.innerWidth - 0.5;
      pointer.y = 0.5 - e.clientY / window.innerHeight;
    };
    window.addEventListener("pointermove", onPointer);

    let motion = startMotion(live.current.full);
    const colors = live.current.colors.map((c) => [...c]) as [Color, Color];
    let pace = startPace();
    let frame = 0;
    let last = performance.now();
    let drawn = 0;
    let lost = false;
    let wasFull = live.current.full;
    // Time spent hidden does not count as slowness.
    const onVisible = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisible);

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (lost) return;
      const { isPlaying, react, full, colors: target, scene, colorChoice, intensity } = live.current;
      // Behind the app 30 frames a second is plenty, and 20 while paused.
      const interval = motion.full > 0.05 || full ? 1000 / 60 : isPlaying ? 1000 / 30 : 1000 / 20;
      // Opening or closing the full screen makes a few uneven frames: they
      // must not be taken for a slow computer.
      if (full !== wasFull) {
        wasFull = full;
        pace = { ...pace, waited: 0, total: 0, frames: 0 };
      }
      if (now - drawn < interval - 3) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      const verdict = judge(pace, now - last, interval);
      pace = verdict.pace;
      if (verdict.giveUp) {
        cancelAnimationFrame(frame);
        live.current.onUnavailable();
        return;
      }
      last = now;
      drawn = now;

      motion = step(motion, getAudioLevel(), { dt, full, playing: isPlaying, react, calm, strength: STRENGTH[intensity] });

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Sharpness only drops once the picture has settled behind the app:
      // changing it mid-way is a visible jump.
      const large = full || motion.full > 0.02;
      let scale = dpr * (large ? 0.9 : 0.6) * pace.quality;
      // Large, sharp screens are drawn smaller and stretched.
      const most = large ? 2.1e6 : 0.9e6;
      scale *= Math.min(1, Math.sqrt(most / (window.innerWidth * window.innerHeight * scale * scale)));
      const width = Math.max(1, Math.round(window.innerWidth * scale));
      const height = Math.max(1, Math.round(window.innerHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl.viewport(0, 0, width, height);
      }

      // A new cover's colours fade in; while playing they drift a little.
      const blend = 1 - Math.exp(-dt / 0.6);
      for (let i = 0; i < 2; i++) {
        for (let c = 0; c < 3; c++) colors[i][c] += (target[i][c] - colors[i][c]) * blend;
      }
      const [a, b] = paletteAt(colorChoice, colors, motion.time);

      center.x += (pointer.x * 0.07 - center.x) * 0.04;
      center.y += (pointer.y * 0.07 - center.y) * 0.04;

      const ready = build(scene) ?? build("spiral");
      if (!ready) return;
      gl.useProgram(ready.program);
      const uniforms = ready.at;
      gl.uniform2f(uniforms.Resolution, width, height);
      gl.uniform2f(uniforms.Center, center.x, center.y);
      gl.uniform1f(uniforms.Time, motion.time);
      gl.uniform1f(uniforms.Flow, motion.flow);
      gl.uniform1f(uniforms.Spin, motion.spin);
      gl.uniform1f(uniforms.Level, motion.level);
      gl.uniform1f(uniforms.Bass, motion.bass);
      gl.uniform1f(uniforms.Beat, motion.beat);
      gl.uniform1f(uniforms.Full, motion.full);
      gl.uniform3f(uniforms.ColorA, a[0], a[1], a[2]);
      gl.uniform3f(uniforms.ColorB, b[0], b[1], b[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Dimmed behind the app (more so on a phone), clear in full screen.
      const quiet = window.innerWidth < 900 ? 0.3 : 0.4;
      canvas.style.opacity = (quiet + (1 - quiet) * motion.full).toFixed(3);
    };
    frame = requestAnimationFrame(draw);

    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
    };
    const onRestored = () => {
      lost = !setUp();
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisible);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      // Browsers allow only a few of these: hand it back when the canvas goes.
      if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="visualizer-canvas"
      data-scene={props.scene}
      aria-hidden="true"
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", pointerEvents: "none", opacity: 0.4 }}
    />
  );
}
