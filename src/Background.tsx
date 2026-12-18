import { useEffect, useRef } from "react";
import { FluidBackground } from "./aura-background";
import { Dynamic3DBackground } from "./components/Dynamic3DBackground";
import { usePalette } from "./usePalette";

interface BackgroundProps {
  coverUrl?: string | null;
  isPlaying?: boolean;
  enableBeat?: boolean;
  fluidSensitivity?: number;
  isMobileLayout?: boolean;
}

export function Background({
  coverUrl,
  isPlaying = true,
  enableBeat = true,
  fluidSensitivity = 1,
  isMobileLayout = false,
}: BackgroundProps) {
  const colors = usePalette(coverUrl);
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
    </div>
  );
}