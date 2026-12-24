// A mix takes a while to fetch. Whatever you start in the meantime is what you
// chose last, and the late mix must not take its place.
import { usePlayerStore } from "./store/player";

let asked = 0;

/**
 * Call when something that takes a while is asked for. The answer says, when it
 * has arrived, whether it is still the one you want.
 */
export function stillWanted(): () => boolean {
  const mine = ++asked;
  const { pickEpoch } = usePlayerStore.getState();
  return () => mine === asked && usePlayerStore.getState().pickEpoch === pickEpoch;
}
