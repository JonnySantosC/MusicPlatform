import { useEffect, useRef } from "react";
import { getAudioLevel, subscribeAudioLevel } from "../monkey-background/renderer/audioLevelBridge";

interface Props {
  colors: string[];
  enableBeat: boolean;
  fluidSensitivity: number;
  isPlaying: boolean;
}

interface Particle3D {
  x: number;
  y: number;
  z: number;
  size: number;
  colorIdx: number;
  speed: number;
}

function parseRgb(color: string, fallback: [number, number, number]): [number, number, number] {
  const m = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(color);
  if (!m) return fallback;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

const DEFAULT_COLORS = [
  "rgb(92, 52, 188)",
  "rgb(36, 118, 196)",
  "rgb(190, 48, 118)",
  "rgb(32, 46, 110)",
];

export function Dynamic3DBackground({
  colors,
  enableBeat,
  fluidSensitivity,
  isPlaying,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const paletteRef = useRef<[number, number, number][]>([]);
  const pointerRef = useRef({ x: 0, y: 0 });
  // Read through a ref so play/pause and settings never restart the animation.
  const liveRef = useRef({ enableBeat, fluidSensitivity, isPlaying });

  useEffect(() => {
    liveRef.current = { enableBeat, fluidSensitivity, isPlaying };
  }, [enableBeat, fluidSensitivity, isPlaying]);

  useEffect(() => {
    const source = colors && colors.length > 0 ? colors : DEFAULT_COLORS;
    const fallbacks: [number, number, number][] = [
      [92, 52, 188],
      [36, 118, 196],
      [190, 48, 118],
      [32, 46, 110],
    ];
    paletteRef.current = source.map((c, i) =>
      parseRgb(c, fallbacks[i % fallbacks.length])
    );
  }, [colors]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current.x = (e.clientX / window.innerWidth - 0.5) * 2;
      pointerRef.current.y = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onPointerMove);
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;

    const resize = () => {
      // Soft glows and particles look the same at this, for a third of the work.
      dpr = Math.min(1.25, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const particles: Particle3D[] = Array.from({ length: 72 }, () => ({
      x: (Math.random() - 0.5) * 1100,
      y: (Math.random() - 0.5) * 750,
      z: 140 + Math.random() * 680,
      size: 2 + Math.random() * 4.5,
      colorIdx: Math.floor(Math.random() * 4),
      speed: 0.25 + Math.random() * 0.75,
    }));

    let angle = 0;
    let smoothBass = 0;
    let smoothOnset = 0;
    let smoothLevel = 0;
    let lastTime = performance.now();

    // One point, filled in again for each use: hundreds are needed a frame.
    const point = { px: 0, py: 0, scale: 0 };
    const project = (
      x: number,
      y: number,
      z: number,
      fov: number,
      cx: number,
      cy: number
    ) => {
      point.scale = fov / Math.max(60, z);
      point.px = cx + x * point.scale;
      point.py = cy + y * point.scale;
      return point;
    };

    // Says the levels are wanted, so they are worked out.
    const unlisten = subscribeAudioLevel(() => {});

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      // 30 frames a second with music, 10 without.
      if (now - lastTime < (liveRef.current.isPlaying ? 30 : 95)) return;
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const audio = getAudioLevel();
      const { enableBeat, fluidSensitivity, isPlaying } = liveRef.current;
      const sens = fluidSensitivity ?? 1;
      const targetBass = enableBeat && isPlaying ? audio.bass * sens : 0;
      const targetOnset = enableBeat && isPlaying ? audio.onset * sens : 0;
      const targetLevel = enableBeat && isPlaying ? audio.level * sens : 0;

      smoothBass += (Math.min(1.2, targetBass) - smoothBass) * 0.26;
      smoothOnset += (Math.min(1.3, targetOnset) - smoothOnset) * 0.39;
      smoothLevel += (Math.min(1.1, targetLevel) - smoothLevel) * 0.23;

      angle += dt * (enableBeat ? 0.32 + smoothLevel * 0.65 : 0.12);

      const cx = width * 0.5 + pointerRef.current.x * 26;
      const cy = height * 0.5 + pointerRef.current.y * 18;
      const fov = Math.min(width, height) * 0.95;

      ctx.clearRect(0, 0, width, height);

      const pal = paletteRef.current.length ? paletteRef.current : [
        [92, 52, 188],
        [36, 118, 196],
        [190, 48, 118],
        [32, 46, 110],
      ];

      // 1. Radial ambient glow using album palette
      const pulseScale = 1 + smoothBass * 0.24 + smoothOnset * 0.22;
      const glowRadius = Math.max(width, height) * 0.55 * pulseScale;
      const c0 = pal[0];
      const c1 = pal[1] ?? pal[0];
      const grad = ctx.createRadialGradient(
        cx,
        cy,
        20,
        cx,
        cy,
        glowRadius
      );
      grad.addColorStop(
        0,
        `rgba(${c0[0]}, ${c0[1]}, ${c0[2]}, ${(0.34 + smoothLevel * 0.18).toFixed(3)})`
      );
      grad.addColorStop(
        0.48,
        `rgba(${c1[0]}, ${c1[1]}, ${c1[2]}, 0.14)`
      );
      grad.addColorStop(1, "rgba(6, 7, 16, 0)");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);

      // 2. 3D Orbital Rings (tilted 3D circles projected onto screen)
      const ringCount = 4;
      for (let r = 0; r < ringCount; r++) {
        const col = pal[r % pal.length];
        const baseRadius = 190 + r * 105 + smoothBass * (38 + r * 12);
        const tiltX = 0.55 + r * 0.16 + pointerRef.current.y * 0.14;
        const tiltZ = angle * (r % 2 === 0 ? 0.8 : -0.65) + r * 0.9;

        ctx.beginPath();
        const segments = 72;
        for (let s = 0; s <= segments; s++) {
          const theta = (s / segments) * Math.PI * 2;
          const rx = Math.cos(theta) * baseRadius;
          const ry = Math.sin(theta) * baseRadius * 0.42;
          const rz = Math.sin(theta) * baseRadius * 0.55;

          // 3D rotation Y then X
          const cosZ = Math.cos(tiltZ);
          const sinZ = Math.sin(tiltZ);
          const x1 = rx * cosZ - ry * sinZ;
          const y1 = rx * sinZ + ry * cosZ;

          const cosX = Math.cos(tiltX);
          const sinX = Math.sin(tiltX);
          const y2 = y1 * cosX - rz * sinX;
          const z2 = y1 * sinX + rz * cosX + 700;

          const p = project(x1, y2, z2, fov, cx, cy);
          if (s === 0) ctx.moveTo(p.px, p.py);
          else ctx.lineTo(p.px, p.py);
        }
        ctx.closePath();
        ctx.strokeStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(
          0.28 + smoothOnset * 0.35
        ).toFixed(3)})`;
        ctx.lineWidth = 1.6 + smoothBass * 2.2 + (r === 0 ? smoothOnset * 2 : 0);
        ctx.stroke();
      }

      // 3. Central 3D glowing core
      const coreR = 54 + smoothBass * 42 + smoothOnset * 30;
      const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, coreR * 1.9);
      const c2 = pal[2] ?? pal[0];
      coreGrad.addColorStop(0, `rgba(255,255,255,${0.28 + smoothOnset * 0.35})`);
      coreGrad.addColorStop(
        0.35,
        `rgba(${c0[0]}, ${c0[1]}, ${c0[2]}, ${0.55 + smoothBass * 0.3})`
      );
      coreGrad.addColorStop(
        0.75,
        `rgba(${c2[0]}, ${c2[1]}, ${c2[2]}, 0.18)`
      );
      coreGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // 4. 3D Floating particles
      for (const pt of particles) {
        pt.z -= dt * (enableBeat ? 35 + smoothLevel * 80 : 16) * pt.speed;
        if (pt.z < 80) {
          pt.z = 780;
          pt.x = (Math.random() - 0.5) * 1100;
          pt.y = (Math.random() - 0.5) * 750;
        }
        const p = project(pt.x, pt.y, pt.z, fov, cx, cy);
        if (p.px < -20 || p.px > width + 20 || p.py < -20 || p.py > height + 20)
          continue;
        const col = pal[pt.colorIdx % pal.length];
        const alpha = Math.min(0.75, Math.max(0.08, p.scale * 1.1));
        ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.px, p.py, Math.max(1, pt.size * p.scale * (1 + smoothBass * 0.35)), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      unlisten();
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: "fixed",
        inset: 0,
        width: "100vw",
        height: "100dvh",
        pointerEvents: "none",
        zIndex: 0,
      }}
    />
  );
}