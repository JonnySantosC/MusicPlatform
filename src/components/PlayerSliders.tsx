// The sliders of the full screen player. Each follows its own setting, so a drag
// does not redraw the whole player at every step.
import { Volume2 } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { tr } from "../i18n";

export function FluidSlider() {
  const fluidSensitivity = usePlayerStore((s) => s.fluidSensitivity);
  const setFluidSensitivity = usePlayerStore((s) => s.setFluidSensitivity);
  return (
    <label
      className="now-playing-fluid"
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: "6px",
        fontSize: "0.74rem",
        opacity: 0.9,
        padding: "0 4px",
      }}
    >
      {tr("Fluid")}
      <input
        type="range"
        min={0.4}
        max={2.2}
        step={0.05}
        value={fluidSensitivity}
        onChange={(e) => setFluidSensitivity(Number(e.target.value))}
        style={{ width: "72px" }}
      />
      <span
        style={{
          fontSize: "0.7rem",
          opacity: 0.8,
          minWidth: "34px",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {fluidSensitivity.toFixed(2)}x
      </span>
    </label>
  );
}

export function VolumePill() {
  const volume = usePlayerStore((s) => s.volume);
  const setVolume = usePlayerStore((s) => s.setVolume);
  return (
    <div
      className="volume-control"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "10px",
        padding: "6px 14px",
        borderRadius: "999px",
        background: "rgba(255,255,255,0.06)",
        border: "1px solid rgba(255,255,255,0.12)",
        width: "fit-content",
        margin: "0 auto",
      }}
    >
      <Volume2 size={16} style={{ opacity: 0.85, flexShrink: 0 }} />
      <input
        type="range"
        min={0}
        max={1}
        step={0.02}
        value={volume ?? 0.8}
        onChange={(e) => setVolume(Number(e.target.value))}
        aria-label={tr("Volume")}
        style={{ width: "150px" }}
      />
      <span
        style={{
          fontSize: "0.74rem",
          opacity: 0.75,
          width: "32px",
          textAlign: "right",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {Math.round((volume ?? 0.8) * 100)}%
      </span>
    </div>
  );
}
