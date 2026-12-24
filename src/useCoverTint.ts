// A page header washed in the colour of its cover.
import type { CSSProperties } from "react";
import { usePalette } from "./usePalette";

export function useCoverTint(coverUrl: string | undefined): { className: string; style?: CSSProperties } {
  const rgb = usePalette(coverUrl).swatches?.[0]?.rgb;
  if (!rgb) return { className: "glass-panel view-header" };
  return { className: "glass-panel view-header view-header-tinted", style: { "--tint": rgb.map(Math.round).join(" ") } as CSSProperties };
}
