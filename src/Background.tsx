import { useEffect, useMemo, useRef, useState } from "react";
import { FluidBackground } from "./aura-background";
import { Dynamic3DBackground } from "./components/Dynamic3DBackground";
import { usePalette } from "./usePalette";
import { SpiralVisualizer } from "./visualizer/SpiralVisualizer";
import { visualizerColors } from "./visualizer/colors";

interface BackgroundProps {
  coverUrl?: string | null;
  isPlaying?: boolean;
  enableBeat?: boolean;
  fluidSensitivity?: number;
  isMobileLayout?: boolean;
  /** "spiral" is the music visualizer, "classic" the earlier background. */
  style?: "spiral" | "classic";
  full?: boolean;
}

export function Background({
  coverUrl,
  isPlaying = true,
  enableBeat = true,
  fluidSensitivity = 1,
  isMobileLayout = false,
  style = "spiral",
  full = false,
}: BackgroundProps) {
  const { colors, swatches } = usePalette(coverUrl);
  const tones = useMemo(() => visualizerColors(swatches), [swatches]);
  // A device without WebGL gets the classic background.
  const [unavailable, setUnavailable] = useState(false);
  const spiral = style === "spiral" && !unavailable;
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    el.style.filter = enableBeat
      ? "saturate(1.25) contrast(1.06)"
      : "saturate(1.0) contrast(1.0)";
  }, [enableBeat]);

  return (
    <div
      ref={wrapperRef}
      className="fluid-bg-wrapper"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        backgroundColor: "#060710",
        overflow: "hidden",
      }}
    >
      {spiral ? (
        <SpiralVisualizer
          colors={tones}
          isPlaying={isPlaying}
          react={enableBeat}
          full={full}
          onUnavailable={() => setUnavailable(true)}
        />
      ) : (
      <>
        <div
          style={{
            position: "absolute",
            inset: 0,
            opacity: 0.72,
            transition: "opacity 300ms ease",
          }}
        >
          <FluidBackground
            colors={colors}
            coverUrl={coverUrl ?? undefined}
            isPlaying={isPlaying}
            isMobileLayout={isMobileLayout}
            enableBeat={enableBeat}
          />
        </div>

        <Dynamic3DBackground
          colors={colors}
          enableBeat={enableBeat}
          fluidSensitivity={fluidSensitivity}
          isPlaying={isPlaying}
        />
      </>
      )}
    </div>
  );
}