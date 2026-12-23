// Which songs Smart Downloads keeps on the device: the ones played most.
import type { Track } from "./store/player";

export const SMART_MOST = 25;
/** Played this often before it counts as a favourite. */
const ENOUGH = 2;

export function mostPlayed(
  plays: Record<string, { count: number }>,
  known: Map<string, Track>,
  skip: (track: Track) => boolean = () => false,
  most = SMART_MOST
): Track[] {
  return Object.entries(plays)
    .filter(([, p]) => p.count >= ENOUGH)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([id]) => known.get(id))
    .filter((t): t is Track => Boolean(t) && t!.source === "youtube" && !skip(t!))
    .slice(0, most);
}
