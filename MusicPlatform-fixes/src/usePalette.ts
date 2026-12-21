import { useEffect, useState } from "react";
import { Vibrant } from "node-vibrant/browser";

const FALLBACK: string[] = [
  "rgb(60, 20, 80)",
  "rgb(100, 40, 60)",
  "rgb(20, 20, 40)",
  "rgb(40, 40, 90)",
];

type Swatch = { rgb: [number, number, number] } | null | undefined;

function boostSaturation(rgb: [number, number, number], factor = 1.15): string {
  const [r0, g0, b0] = rgb.map((v) => v / 255);

  const max = Math.max(r0, g0, b0);
  const min = Math.min(r0, g0, b0);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return `rgb(${Math.round(r0 * 255)}, ${Math.round(g0 * 255)}, ${Math.round(
      b0 * 255
    )})`;
  }

  let h = 0;
  let s = delta / (1 - Math.abs(2 * lightness - 1));

  switch (max) {
    case r0:
      h = ((g0 - b0) / delta) % 6;
      break;
    case g0:
      h = (b0 - r0) / delta + 2;
      break;
    case b0:
      h = (r0 - g0) / delta + 4;
      break;
  }

  h = Math.round(h * 60);
  if (h < 0) h += 360;

  s = Math.min(1, s * factor);

  const c = (1 - Math.abs(2 * lightness - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lightness - c / 2;

  let r2: number, g2: number, b2: number;
  if (h < 60) [r2, g2, b2] = [c, x, 0];
  else if (h < 120) [r2, g2, b2] = [x, c, 0];
  else if (h < 180) [r2, g2, b2] = [0, c, x];
  else if (h < 240) [r2, g2, b2] = [0, x, c];
  else if (h < 300) [r2, g2, b2] = [x, 0, c];
  else [r2, g2, b2] = [c, 0, x];

  return `rgb(${Math.round((r2 + m) * 255)}, ${Math.round(
    (g2 + m) * 255
  )}, ${Math.round((b2 + m) * 255)})`;
}

export function usePalette(coverUrl?: string | null): string[] {
  const [colors, setColors] = useState<string[]>(FALLBACK);

  useEffect(() => {
    let cancelled = false;

    const apply = (next: string[]) => {
      if (!cancelled) setColors(next);
    };

    if (!coverUrl) {
      queueMicrotask(() => apply(FALLBACK));
      return;
    }

    Vibrant.from(coverUrl)
      .getPalette()
      .then((palette) => {
        if (cancelled) return;

        const swatches: Swatch[] = [
          palette.Vibrant,
          palette.DarkVibrant,
          palette.LightVibrant,
          palette.Muted,
          palette.DarkMuted,
          palette.LightMuted,
        ];

        const picks = swatches
          .filter((s): s is { rgb: [number, number, number] } => Boolean(s?.rgb))
          .slice(0, 4)
          .map((s) => boostSaturation(s.rgb));

        apply(picks.length >= 4 ? picks : FALLBACK);
      })
      .catch((error) => {
        console.warn("Palette extraction failed:", error);
        apply(FALLBACK);
      });

    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  return colors;
}
