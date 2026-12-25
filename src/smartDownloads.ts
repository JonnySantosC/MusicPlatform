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
  const often = Object.entries(plays)
    .filter(([, p]) => p.count >= ENOUGH)
    .sort((a, b) => b[1].count - a[1].count);
  const out: Track[] = [];
  // Stops once there are enough: a long history is not gone through to the end.
  for (const [id] of often) {
    if (out.length >= most) break;
    const track = known.get(id);
    if (track?.source === "youtube" && !skip(track)) out.push(track);
  }
  return out;
}
