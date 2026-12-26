import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { FlowingLayer } from "./mobile/index";
import { createFlowingLayers, defaultColors as mobileDefaultColors } from "./mobile/index";
import { UIBackgroundRender } from "./renderer/UIBackgroundRender";
import { WebWorkerBackgroundRender } from "./renderer/WebWorkerBackgroundRender";
import { usePageActive } from "./usePageActive";

const desktopGradientDefaults = [
  "rgb(60, 20, 80)",
  "rgb(100, 40, 60)",
  "rgb(20, 20, 40)",
  "rgb(40, 40, 90)",
];

const FLOW_SPEED = 0.8;
/** How much smaller the plain fallback draws its layers before stretching them. */
const SHRINK = 4;
const BLUR = 35;

const calculateTransform = (layer: FlowingLayer, elapsed: number) => {
  const progress =
    ((elapsed + layer.startTime) % layer.duration) / layer.duration;

  const x = layer.startX + Math.sin(progress * Math.PI * 2) * 0.15;
  const y = layer.startY + Math.cos(progress * Math.PI * 2) * 0.12;
  const scale = layer.startScale + Math.sin(progress * Math.PI * 2) * 0.08;
  const rotation = Math.sin(progress * Math.PI * 2) * 0.08;

  return { x, y, scale, rotation };
};

export interface FluidBackgroundProps {
  loading?: string;
  colors?: string[];
  isPlaying?: boolean;
  coverUrl?: string;
  isMobileLayout?: boolean;
  /** Follow the shared low-frequency envelope; disabled by default. No FFT is used. */
  enableBeat?: boolean;
}

const FluidBackground: React.FC<FluidBackgroundProps> = ({
  colors,
  loading = "Loading…",
  isPlaying = false,
  coverUrl,
  isMobileLayout = false,
  enableBeat = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<
    UIBackgroundRender | WebWorkerBackgroundRender | null
  >(null);
  const layersRef = useRef<FlowingLayer[]>([]);
  const smallRef = useRef<HTMLCanvasElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  const beatRef = useRef(enableBeat);
  /** The animation's own clock, which only runs while music does. */
  const clockRef = useRef({ elapsed: 0, last: 0 });
  const [workerFailed, setWorkerFailed] = useState(false);
  const colorsRef = useRef<string[] | undefined>(colors);
  const coverUrlRef = useRef<string | undefined>(coverUrl);
  const [canvasInstanceKey, setCanvasInstanceKey] = useState(0);
  const [workerSupported] = useState(
    () => typeof document !== "undefined" && WebWorkerBackgroundRender.isSupported(document.createElement("canvas")),
  );
  // The worker draws any layout. Only the plain fallback is built per layout, so
  // that resizing across the two does not tear the worker down.
  const drawnLayout = workerSupported && !workerFailed ? false : isMobileLayout;
  const active = usePageActive();
  const activeRef = useRef(active);

  const normalizedColors = useMemo(
    () => (colors && colors.length > 0 ? colors : mobileDefaultColors),
    [colors],
  );

  const colorKey = useMemo(
    () => normalizedColors.join("|"),
    [normalizedColors],
  );

  useEffect(() => {
    colorsRef.current = colors;
  }, [colors]);

  useEffect(() => {
    coverUrlRef.current = coverUrl;
  }, [coverUrl]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    beatRef.current = enableBeat;
  }, [enableBeat]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (!isMobileLayout) {
      layersRef.current = [];
      return;
    }
    if (!workerFailed && canvasRef.current && WebWorkerBackgroundRender.isSupported(canvasRef.current)) return;
    let cancelled = false;
    const generate = async () => {
      const newLayers = await createFlowingLayers(
        normalizedColors,
        coverUrl,
        4,
      );
      if (cancelled) return;
      layersRef.current = newLayers;
      if (rendererRef.current instanceof UIBackgroundRender) rendererRef.current.invalidate();
    };
    generate();
    return () => {
      cancelled = true;
    };
  }, [colorKey, coverUrl, normalizedColors, isMobileLayout, workerFailed]);

  const renderMobileFrame = useCallback(
    (ctx: CanvasRenderingContext2D, currentTime: number) => {
      const width = ctx.canvas.width;
      const height = ctx.canvas.height;
      // A long gap (a pause, a hidden tab) moves the clock only a little, so
      // the picture carries on from where it was.
      const clock = clockRef.current;
      if (isPlayingRef.current && clock.last) clock.elapsed += Math.min(100, currentTime - clock.last);
      clock.last = isPlayingRef.current ? currentTime : 0;
      const elapsed = clock.elapsed;

      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, width, height);

      if (layersRef.current.length === 0) {
        ctx.fillStyle = "#222";
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = "#666";
        ctx.font = "16px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(loading, width / 2, height / 2);
        return;
      }

      const small = (smallRef.current ??= document.createElement("canvas"));
      const w = Math.ceil(width / SHRINK);
      const h = Math.ceil(height / SHRINK);
      if (small.width !== w || small.height !== h) {
        small.width = w;
        small.height = h;
      }
      const sctx = small.getContext("2d");
      if (!sctx) return;
      sctx.fillStyle = "#000";
      sctx.fillRect(0, 0, w, h);
      layersRef.current.forEach((layer, index) => {
        const transform = calculateTransform(layer, elapsed * FLOW_SPEED);
        sctx.save();
        sctx.translate(w / 2, h / 2);
        sctx.rotate(transform.rotation);
        sctx.scale(transform.scale, transform.scale);
        sctx.translate(w * transform.x, h * transform.y);
        sctx.globalCompositeOperation = "screen";
        sctx.globalAlpha = 0.5 + index * 0.05;
        sctx.filter = `blur(${BLUR / SHRINK}px)`;
        const drawWidth = w * 1.5;
        const drawHeight = h * 1.5;
        sctx.drawImage(
          layer.image,
          -drawWidth / 2,
          -drawHeight / 2,
          drawWidth,
          drawHeight,
        );
        sctx.restore();
      });
      ctx.drawImage(small, 0, 0, width, height);
    },
    [loading],
  );

  const renderGradientFrame = useCallback((ctx: CanvasRenderingContext2D) => {
    const width = ctx.canvas.width;
    const height = ctx.canvas.height;
    const palette =
      colorsRef.current && colorsRef.current.length > 0
        ? colorsRef.current
        : desktopGradientDefaults;
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    palette.forEach((color, index) => {
      gradient.addColorStop(index / Math.max(1, palette.length - 1), color);
    });
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  }, []);

  useEffect(() => {
    const resize = () => {
      const width = window.innerWidth;
      const height = window.innerHeight;
      const canvas = canvasRef.current;
      if (!canvas) return;

      if (canvas.dataset.offscreenTransferred === "true") {
        if (rendererRef.current instanceof WebWorkerBackgroundRender) {
          rendererRef.current.resize(width, height);
        }
        return;
      }

      if (rendererRef.current instanceof WebWorkerBackgroundRender) {
        rendererRef.current.resize(width, height);
        return;
      }

      canvas.width = width;
      canvas.height = height;
      rendererRef.current?.resize(width, height);
    };

    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [isMobileLayout, canvasInstanceKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    if (canvas.dataset.offscreenTransferred === "true") {
      setCanvasInstanceKey((prev) => prev + 1);
      return;
    }

    const shouldUseWorker =
      !workerFailed && WebWorkerBackgroundRender.isSupported(canvas);

    if (
      shouldUseWorker &&
      rendererRef.current instanceof WebWorkerBackgroundRender
    ) {
      return;
    }

    if (rendererRef.current) {
      rendererRef.current.stop();
      rendererRef.current = null;
    }

    if (shouldUseWorker) {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const workerRenderer = new WebWorkerBackgroundRender(canvas, () => setWorkerFailed(true));
      workerRenderer.setBeat(beatRef.current);
      workerRenderer.start(colorsRef.current ?? []);
      workerRenderer.setPlaying(isPlayingRef.current);
      workerRenderer.setPaused(!activeRef.current);

      if (coverUrlRef.current) {
        workerRenderer.setCoverImage(coverUrlRef.current);
      }

      rendererRef.current = workerRenderer;
      return () => {
        workerRenderer.stop();
        if (rendererRef.current === workerRenderer) rendererRef.current = null;
      };
    }

    const renderCallback = drawnLayout
      ? renderMobileFrame
      : renderGradientFrame;
    // The drift is slow: 30 frames a second is plenty.
    const uiRenderer = new UIBackgroundRender(canvas, renderCallback, 30);
    uiRenderer.resize(window.innerWidth, window.innerHeight);
    // The desktop gradient never moves: it is drawn once per change.
    uiRenderer.setPaused(!drawnLayout || !activeRef.current || !isPlayingRef.current);
    uiRenderer.start();
    rendererRef.current = uiRenderer;

    return () => {
      uiRenderer.stop();
      rendererRef.current = null;
    };
  }, [
    drawnLayout,
    renderGradientFrame,
    renderMobileFrame,
    canvasInstanceKey,
    workerFailed,
  ]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (renderer instanceof WebWorkerBackgroundRender) renderer.setPaused(!active);
  }, [active, canvasInstanceKey, isMobileLayout]);

  // Sync colors, playing state, and cover image to the worker
  useEffect(() => {
    const renderer = rendererRef.current;
    if (renderer instanceof WebWorkerBackgroundRender) renderer.setBeat(enableBeat);
  }, [enableBeat]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (renderer instanceof WebWorkerBackgroundRender) {
      renderer.setColors(colors ?? []);
      renderer.setPlaying(isPlaying);
    } else if (renderer instanceof UIBackgroundRender) {
      renderer.setPaused(!isMobileLayout || !active || !isPlaying);
      renderer.invalidate();
    }
  }, [colors, isPlaying, active, isMobileLayout]);

  useEffect(() => {
    const renderer = rendererRef.current;
    if (!(renderer instanceof WebWorkerBackgroundRender)) return;
    renderer.setCoverImage(coverUrl ?? "");
  }, [coverUrl]);

  const canvasKey = `${drawnLayout ? "mobile" : "desktop"}-${canvasInstanceKey}`;

  return (
    <>
      <canvas
        ref={canvasRef}
        key={canvasKey}
        className="fixed inset-0 w-full h-full bg-black block"
        style={{ touchAction: "none" }}
      />
      <div
        className="fixed inset-0 w-full h-full pointer-events-none opacity-[0.03] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E\")",
        }}
      />
    </>
  );
};

export default FluidBackground;