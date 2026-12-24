// The boxes on Home that can be shown or put away, and the hello above them.

export const HOME_CARDS = [
  ["flow", "My Flow"],
  ["weekly", "Discover Weekly"],
  ["dj", "Aura DJ"],
  ["describe", "Describe a playlist"],
  ["blend", "Blend"],
  ["samples", "Samples"],
  ["game", "Guess the Song"],
  ["daylist", "Time of day mix"],
  ["drive", "Daily Drive"],
] as const;

export type HomeCard = (typeof HOME_CARDS)[number][0];

export const isHomeCard = (value: unknown): value is HomeCard => HOME_CARDS.some(([id]) => id === value);

/** "Good evening, Sam". The name a device starts with is not used. */
export function greeting(now: Date, name?: string): string {
  const hour = now.getHours();
  const hello = hour >= 5 && hour < 12 ? "Good morning" : hour >= 12 && hour < 18 ? "Good afternoon" : "Good evening";
  return name && !/^user( \d+)?$/i.test(name) ? `${hello}, ${name}` : hello;
}
