import { useEffect, useRef } from "react";
import { getAudioLevel, subscribeAudioLevel } from "../monkey-background/renderer/audioLevelBridge";
import { paletteAt, SCENES, STRENGTH, type ColorChoice, type Intensity, type Scene } from "./options";
import { answering, followBands, judge, startMotion, startPace, step } from "./motion";
import { BUILDERS } from "./scenes";
import type { Drawer } from "./scenes/kit";
import type { Color } from "./colors";

interface Props {
  /** Colours taken from the cover picture. */
  colors: [Color, Color];
  scene: Scene;
  colorChoice: ColorChoice;
  intensity: Intensity;
  /** How much more than usual it shows behind the app. 1 is the quiet look. */
  behind: number;
  isPlaying: boolean;
  react: boolean;
  /** Full screen: brighter, busier and more reactive. */
  full: boolean;
  onUnavailable: () => void;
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
      powerPreference: "low-power",
    });
    if (!gl) {
      live.current.onUnavailable();
      return;
    }

    // Each scene is built the first time it is shown, then kept.
    let built = new Map<Scene, Drawer | null>();
    const build = (scene: Scene) => {
      let drawer = built.get(scene);
      if (drawer === undefined) {
        drawer = BUILDERS[scene](gl);
        built.set(scene, drawer);
      }
      return drawer;
    };
    const setUp = () => {
      built = new Map();
      return Boolean(build(live.current.scene) ?? build(SCENES[0][0]));
    };
    if (!setUp()) {
      live.current.onUnavailable();
      return;
    }

    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // Keeps the audio analysis running while this is on screen.
    const unsubscribe = subscribeAudioLevel(() => {});

    let motion = startMotion(live.current.full);
    const bands = new Float32Array(16);
    const colors = live.current.colors.map((c) => [...c]) as [Color, Color];
    let pace = startPace();
    let frame = 0;
    let last = performance.now();
    let drawn = 0;
    let lost = false;
    let wasFull = live.current.full;
    let shown = live.current.scene;
    // A new scene fades in rather than jumping.
    let fade = 0;
    let painted = "";
    // Time spent hidden does not count as slowness.
    const onVisible = () => {
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisible);

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (lost) return;
      const { isPlaying, react, full, colors: target, scene, colorChoice, intensity, behind } = live.current;
      // Behind the app 30 frames a second is plenty, and 20 while paused.
      const interval = motion.full > 0.05 || full ? 1000 / 60 : isPlaying ? 1000 / 30 : 1000 / 20;
      // Opening or closing the full screen, or a new scene, makes a few uneven
      // frames: they must not be taken for a slow computer.
      if (full !== wasFull || scene !== shown) {
        if (scene !== shown) fade = 0;
        wasFull = full;
        shown = scene;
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

      const audio = getAudioLevel();
      const strength = STRENGTH[intensity];
      motion = step(motion, audio, { dt, full, playing: isPlaying, react, calm, strength });
      followBands(bands, calm ? [] : audio.spectrum, motion, { dt, strength: answering(motion, isPlaying, react, strength) });

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      // Sharpness only drops once the picture has settled behind the app:
      // changing it mid-way is a visible jump.
      const large = full || motion.full > 0.02;
      let scale = dpr * (large ? 0.9 : 0.7) * pace.quality;
      // Large, sharp screens are drawn smaller and stretched.
      const most = large ? 2.1e6 : 1.1e6;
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

      const drawer = build(scene) ?? build(SCENES[0][0]);
      if (!drawer) return;
      // Phones draw fewer dots and lines, as does any device that is struggling.
      const small = Math.min(window.innerWidth, window.innerHeight) < 600;
      drawer.draw({
        time: motion.time,
        clock: motion.clock,
        mood: motion.mood,
        level: motion.level,
        bass: motion.bass,
        beat: motion.beat,
        bands,
        width,
        height,
        detail: pace.quality * (small ? 0.75 : 1),
        full: motion.full,
        tint: paletteAt(colorChoice, colors, motion.time),
      });
      // Dimmed behind the app (more so on a phone), clear in full screen.
      const quiet = Math.min(0.95, (window.innerWidth < 900 ? 0.3 : 0.4) * behind);
      fade = Math.min(1, fade + dt * 1.8);
      const opacity = ((quiet + (1 - quiet) * motion.full) * fade).toFixed(3);
      if (opacity !== painted) canvas.style.opacity = painted = opacity;
    };
    frame = requestAnimationFrame(draw);

    const onLost = (e: Event) => {
      e.preventDefault();
      lost = true;
      cancelAnimationFrame(frame);
    };
    const onRestored = () => {
      lost = !setUp();
      if (lost) return;
      cancelAnimationFrame(frame);
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", onRestored);

    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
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
      style={{ position: "fixed", inset: 0, width: "100vw", height: "100dvh", pointerEvents: "none", opacity: 0 }}
    />
  );
}
