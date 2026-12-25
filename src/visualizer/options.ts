// What the listener can choose about the visualizer.
import { DEFAULT_COLORS, fromHsl, toHsl, type Color } from "./colors";
import { tr } from "../i18n";

export const SCENES = [
  ["funnel", tr("Rainbow Rings")],
  ["lotus", tr("Ring Bloom")],
  ["beads", tr("Soft Beads")],
  ["urchin", tr("Urchin")],
  ["hills", tr("Wire Hills")],
  ["marble", tr("Marble Globe")],
  ["tunnel", tr("Ribbon Tunnel")],
  ["embers", tr("Red Rivers")],
  ["night", tr("Night Streaks")],
  ["neon", tr("Neon Streaks")],
  ["cascade", tr("Blue Cascade")],
] as const;

export const COLOR_CHOICES = [
  ["original", tr("As designed")],
  ["cover", tr("From cover")],
  ["rainbow", tr("Rainbow")],
  ["gold", tr("Gold")],
  ["blue", tr("Blue")],
] as const;
export const INTENSITY_CHOICES = [
  ["calm", tr("Calm")],
  ["normal", tr("Normal")],
  ["lively", tr("Lively")],
] as const;

export type Scene = (typeof SCENES)[number][0];
export type ColorChoice = (typeof COLOR_CHOICES)[number][0];
export type Intensity = (typeof INTENSITY_CHOICES)[number][0];

/** How much of the animation shows while it sits behind the app: a multiple of the quiet look. */
export const BACKDROP_CHOICES = [
  ["soft", tr("Soft")],
  ["medium", tr("Medium")],
  ["bright", tr("Bright")],
] as const;
export type Backdrop = (typeof BACKDROP_CHOICES)[number][0];
export const BEHIND: Record<Backdrop, number> = { soft: 1, medium: 1.6, bright: 2.3 };

/** How strongly each setting reacts to the music. */
export const STRENGTH: Record<Intensity, number> = { calm: 0.55, normal: 1, lively: 1.5 };

const BLUE: [Color, Color] = [
  [0.2, 0.62, 1.0],
  [0.48, 0.34, 1.0],
];

/** The two colours to draw with at this moment, or none to keep each scene's own. */
export function paletteAt(choice: ColorChoice, cover: [Color, Color], time: number): [Color, Color] | null {
  if (choice === "original") return null;
  if (choice === "rainbow") return [fromHsl(time * 9, 0.9, 0.6), fromHsl(time * 9 + 70, 0.9, 0.58)];
  const base = choice === "gold" ? DEFAULT_COLORS : choice === "blue" ? BLUE : cover;
  // A little drift keeps one colour from looking flat.
  const drift = Math.sin(time * 0.11) * 14;
  return base.map((color) => {
    const [h, s, l] = toHsl(color);
    return fromHsl(h + drift, s, l);
  }) as [Color, Color];
}
