// The visualizer's colours, taken from the cover picture.
export interface Swatch {
  rgb: [number, number, number];
  population: number;
}

/** Red, green and blue from 0 to 1. */
export type Color = [number, number, number];

/** Used when a song has no picture: warm gold. */
export const DEFAULT_COLORS: [Color, Color] = [
  [1.0, 0.76, 0.2],
  [1.0, 0.5, 0.08],
];

export function toHsl([r, g, b]: Color): [number, number, number] {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

export function fromHsl(h: number, s: number, l: number): Color {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const k = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((k % 2) - 1));
  const [r, g, b] =
    k < 1 ? [c, x, 0] : k < 2 ? [x, c, 0] : k < 3 ? [0, c, x] : k < 4 ? [0, x, c] : k < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return [r + m, g + m, b + m];
}

/** Light enough to glow on black, keeping the picture's hue. */
const glow = (h: number, s: number) => fromHsl(h, Math.min(1, Math.max(0.72, s)), 0.6);

/**
 * The strongest colour in the picture and a second one to go with it. A black
 * and white picture gives silver; no picture gives the default.
 */
export function visualizerColors(swatches: Swatch[] | null): [Color, Color] {
  if (!swatches?.length) return DEFAULT_COLORS;
  const most = Math.max(1, ...swatches.map((s) => s.population));
  const ranked = swatches
    .map((s) => {
      const [h, sat, l] = toHsl([s.rgb[0] / 255, s.rgb[1] / 255, s.rgb[2] / 255]);
      // Colourful, common, and neither nearly black nor nearly white.
      const score = sat * (0.25 + Math.sqrt(s.population / most)) * (1 - Math.abs(l - 0.5) * 1.4);
      return { h, sat, l, score };
    })
    .filter((s) => s.sat > 0.18 && s.l > 0.08 && s.l < 0.92)
    .sort((a, b) => b.score - a.score);

  if (!ranked.length) return [fromHsl(220, 0.12, 0.82), fromHsl(220, 0.18, 0.62)];
  const [first] = ranked;
  const other = ranked.find((s) => {
    const gap = Math.abs(((s.h - first.h + 540) % 360) - 180);
    return gap > 25 && s.score > first.score * 0.2;
  });
  return [glow(first.h, first.sat), other ? glow(other.h, other.sat) : glow(first.h + 22, first.sat)];
}
