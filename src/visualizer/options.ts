// What the listener can choose about the visualizer.
import { DEFAULT_COLORS, fromHsl, toHsl, type Color } from "./colors";
import { tr } from "../i18n";

export const SCENES = [
  ["spiral", tr("Spiral Light")],
  ["aurora", tr("Aurora")],
  ["rings", tr("Pulse Rings")],
  ["stars", tr("Starlight")],
  ["bloom", tr("Neon Bloom")],
  ["orb", tr("Sound Orb")],
  ["ripples", tr("Ripple Tunnel")],
  ["dots", tr("Light Dots")],
] as const;

export const SCENE_CHOICES = [...SCENES, ["auto", tr("Auto")]] as const;
export const COLOR_CHOICES = [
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
export type SceneChoice = (typeof SCENE_CHOICES)[number][0];
export type ColorChoice = (typeof COLOR_CHOICES)[number][0];
export type Intensity = (typeof INTENSITY_CHOICES)[number][0];

/** How strongly each setting reacts to the music. */
export const STRENGTH: Record<Intensity, number> = { calm: 0.55, normal: 1, lively: 1.5 };

/** "Auto" gives every song its own scene, the same one each time. */
export function sceneFor(choice: SceneChoice, songId: string): Scene {
  if (choice !== "auto") return choice;
  let hash = 0;
  for (let i = 0; i < songId.length; i++) hash = (hash * 31 + songId.charCodeAt(i)) >>> 0;
  return SCENES[hash % SCENES.length][0];
}

const BLUE: [Color, Color] = [
  [0.2, 0.62, 1.0],
  [0.48, 0.34, 1.0],
];

/** The two colours to draw with at this moment. */
export function paletteAt(choice: ColorChoice, cover: [Color, Color], time: number): [Color, Color] {
  if (choice === "rainbow") return [fromHsl(time * 9, 0.9, 0.6), fromHsl(time * 9 + 70, 0.9, 0.58)];
  const base = choice === "gold" ? DEFAULT_COLORS : choice === "blue" ? BLUE : cover;
  // A little drift keeps one colour from looking flat.
  const drift = Math.sin(time * 0.11) * 14;
  return base.map((color) => {
    const [h, s, l] = toHsl(color);
    return fromHsl(h + drift, s, l);
  }) as [Color, Color];
}
