// The boxes on Home that can be shown or put away, and the hello above them.
import { tr } from "./i18n";

export const HOME_CARDS = [
  ["picks", tr("Quick Picks")],
  ["flow", tr("My Flow")],
  ["weekly", tr("Discover Weekly")],
  ["dj", tr("Monkey DJ")],
  ["describe", tr("Describe a playlist")],
  ["blend", tr("Blend")],
  ["samples", tr("Samples")],
  ["game", tr("Guess the Song")],
  ["daylist", tr("Time of day mix")],
  ["drive", tr("Daily Drive")],
] as const;

export type HomeCard = (typeof HOME_CARDS)[number][0];

export const isHomeCard = (value: unknown): value is HomeCard => HOME_CARDS.some(([id]) => id === value);

/** "Good evening, Sam". The name a device starts with is not used. */
export function greeting(now: Date, name?: string): string {
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 12 ? tr("Good morning") : hour >= 12 && hour < 18 ? tr("Good afternoon") : tr("Good evening");
  return name && !/^user( \d+)?$/i.test(name) ? `${hello}, ${name}` : hello;
}
