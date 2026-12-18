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
  let [r, g, b] = rgb.map((v) => v / 255);

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  const delta = max - min;

  if (delta === 0) {
    return `rgb(${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)})`;
  }

  let h = 0;
  let s = delta / (1 - Math.abs(2 * lightness - 1));

  switch (max) {
    case r:
      h = ((g - b) / delta) % 6;
      break;
    case g:
      h = (b - r) / delta + 2;
      break;
    case b:
      h = (r - g) / delta + 4;
      break;
  }

  h = Math.round(h * 60);
  if (h < 0) h += 360;

  s = Math.min(1, s * factor);

  const c = (1 - Math.abs(2 * lightness - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lightness - c / 2;

  let [r2, g2, b2] = [0, 0, 0];
  if (h < 60) [r2, g2, b2] = [c, x, 0];
  else if (h < 120) [r2, g2, b2] = [x, c, 0];
  else if (h < 180) [r2, g2, b2] = [0, c, x];
  else if (h < 240) [r2, g2, b2] = [0, x, c];
  else if (h < 300) [r2, g2, b2] = [x, 0, c];
  else [r2, g2, b2] = [c, 0, x];

  return `rgb(${Math.round((r2 + m) * 255)}, ${Math.round((g2 + m) * 255)}, ${Math.round((b2 + m) * 255)})`;
}

export function usePalette(coverUrl?: string | null): string[] {
  const [colors, setColors] = useState<string[]>(FALLBACK);

  useEffect(() => {
    if (!coverUrl) {
      setColors(FALLBACK);
      return;
    }

    let cancelled = false;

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

        if (picks.length >= 4) {
          setColors(picks);
        } else {
          setColors(FALLBACK);
        }
      })
      .catch((error) => {
        console.warn("Palette extraction failed:", error);
        if (!cancelled) setColors(FALLBACK);
      });

    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  return colors;
}