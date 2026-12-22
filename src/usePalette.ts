import { useEffect, useMemo, useState } from "react";
import { Vibrant } from "node-vibrant/browser";
import type { Swatch as CoverSwatch } from "./visualizer/colors";

const FALLBACK: string[] = [
  "rgb(60, 20, 80)",
  "rgb(100, 40, 60)",
  "rgb(20, 20, 40)",
  "rgb(40, 40, 90)",
];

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
const cache = new Map<string, CoverSwatch[]>();

// The app's own icon stands in when a song or station has no picture.
const hasPicture = (url?: string | null): url is string => Boolean(url) && url !== "/icon.svg";

async function readCover(url: string): Promise<CoverSwatch[]> {
  const palette = await Vibrant.from(url).getPalette();
  return [
    palette.Vibrant,
    palette.DarkVibrant,
    palette.LightVibrant,
    palette.Muted,
    palette.DarkMuted,
    palette.LightMuted,
  ].flatMap((s) => (s?.rgb ? [{ rgb: s.rgb as [number, number, number], population: s.population }] : []));
}

/**
 * The cover's colours: "colors" for the classic background, "swatches" (null
 * without a picture) for the visualizer.
 */
export function usePalette(coverUrl?: string | null): { colors: string[]; swatches: CoverSwatch[] | null } {
  const [found, setFound] = useState<{ url: string; swatches: CoverSwatch[] } | null>(null);
  const url = hasPicture(coverUrl) ? coverUrl : null;

  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    const show = (swatches: CoverSwatch[]) => {
      if (!cancelled) setFound({ url, swatches });
    };
    const extract = () => {
      const known = cache.get(url);
      if (known) return show(known);
      void readCover(url)
        .then((swatches) => {
          cache.set(url, swatches);
          if (cache.size > 100) cache.delete(cache.keys().next().value as string);
          show(swatches);
        })
        .catch((error) => {
          console.warn("Palette extraction failed:", error);
          show([]);
        });
    };
    // Skipping through songs should not analyse every cover on the way.
    const timer = window.setTimeout(extract, 180);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [url]);

  // Until the new cover is read, the previous colours stay.
  const swatches = url ? found?.swatches ?? null : null;
  const colors = useMemo(
    () => (swatches && swatches.length >= 4 ? swatches.slice(0, 4).map((s) => boostSaturation(s.rgb)) : FALLBACK),
    [swatches]
  );
  return { colors, swatches };
}
