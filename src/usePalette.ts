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
  const [r, g, b] = rgb.map((v) => v / 255);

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

  let r2 = 0;
  let g2 = 0;
  let b2 = 0;
  if (h < 60) { r2 = c; g2 = x; }
  else if (h < 120) { r2 = x; g2 = c; }
  else if (h < 180) { g2 = c; b2 = x; }
  else if (h < 240) { g2 = x; b2 = c; }
  else if (h < 300) { r2 = x; b2 = c; }
  else { r2 = c; b2 = x; }

  return `rgb(${Math.round((r2 + m) * 255)}, ${Math.round((g2 + m) * 255)}, ${Math.round((b2 + m) * 255)})`;
}

// Covers already analysed this session.
const paletteCache = new Map<string, string[]>();

export function usePalette(coverUrl?: string | null): string[] {
  const [colors, setColors] = useState<string[]>(FALLBACK);

  useEffect(() => {
    if (!coverUrl) {
      setColors(FALLBACK);
      return;
    }

    const known = paletteCache.get(coverUrl);
    if (known) {
      setColors(known);
      return;
    }

    let cancelled = false;
    const extract = () =>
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

          const next = picks.length >= 4 ? picks : FALLBACK;
          paletteCache.set(coverUrl, next);
          if (paletteCache.size > 100) {
            paletteCache.delete(paletteCache.keys().next().value as string);
          }
          setColors(next);
        })
        .catch((error) => {
          console.warn("Palette extraction failed:", error);
          if (!cancelled) setColors(FALLBACK);
        });

    // Skipping through songs should not analyse every cover on the way.
    const timer = window.setTimeout(extract, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [coverUrl]);

  return colors;
}