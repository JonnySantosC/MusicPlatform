import { useEffect, useRef } from "react";
import { getAudioLevel, subscribeAudioLevel } from "../monkey-background/renderer/audioLevelBridge";
import { usePlayerStore } from "../store/player";
import { tr } from "../i18n";

export function SpectrumVisualizer({
  height = 64,
  isMobile = false,
}: {
  height?: number;
  isMobile?: boolean;
}) {
  const showSpectrum = usePlayerStore((s) => s.showSpectrum);
  const barsRef = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (isMobile || !showSpectrum) return;
    // Says the levels are wanted, so they are worked out.
    const unlisten = subscribeAudioLevel(() => {});
    let raf = 0;
    const update = () => {
      raf = requestAnimationFrame(update);
      const spec = getAudioLevel().spectrum ?? [];
      for (let i = 0; i < 16; i++) {
        const el = barsRef.current[i];
        if (!el) continue;
        const val = spec[i] ?? 0;
        const pct = Math.max(8, Math.min(100, Math.pow(val, 0.85) * 100));
        el.style.height = `${pct}%`;
        el.style.opacity = val > 0.03 ? "1" : "0.45";
      }
    };
    raf = requestAnimationFrame(update);
    return () => {
      cancelAnimationFrame(raf);
      unlisten();
    };
  }, [isMobile, showSpectrum]);

  if (isMobile || !showSpectrum) return null;

  return (
    <div
      style={{
        display: "flex",
        alignItems: "flex-end",
        gap: "4px",
        height,
        padding: "6px 10px",
        borderRadius: "12px",
        background: "rgba(0,0,0,0.32)",
        border: "1px solid rgba(255,255,255,0.08)",
      }}
      title={tr("Live 16-band Spectrum (Desktop)")}
    >
      {Array.from({ length: 16 }).map((_, i) => (
        <div
          key={i}
          ref={(el) => {
            barsRef.current[i] = el;
          }}
          style={{
            flex: 1,
            height: "8%",
            minHeight: "4px",
            borderRadius: "999px 999px 3px 3px",
            background: `linear-gradient(180deg, hsl(${275 - i * 7}, 95%, 72%), hsl(${215 - i * 5}, 90%, 52%))`,
            boxShadow: `0 0 8px hsla(${265 - i * 6}, 90%, 65%, 0.4)`,
          }}
        />
      ))}
    </div>
  );
}