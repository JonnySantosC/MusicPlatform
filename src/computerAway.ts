// Whether the computer that runs Monkey Music can be reached. Only a device
// that keeps its own copies of songs needs to know: there, only those play
// while it cannot.
import { useSyncExternalStore } from "react";

let away = false;
const listeners = new Set<() => void>();

export const computerAway = () => away;

// Which songs this device holds itself. Given by phoneStore, which the music
// store cannot import.
let holds: (id: string) => boolean = () => true;
export const heldHere = (id: string) => holds(id);
export function setHeldCheck(check: (id: string) => boolean) {
  holds = check;
}

// Whether this device surely has no copy of a song. Unknown counts as "no".
let lacks: (id: string) => boolean = () => false;
export const surelyNotHere = (id: string) => lacks(id);
export function setLacksCheck(check: (id: string) => boolean) {
  lacks = check;
}

export function setComputerAway(next: boolean) {
  if (next === away) return;
  away = next;
  listeners.forEach((changed) => changed());
}

export function watchComputer(changed: () => void): () => void {
  listeners.add(changed);
  return () => listeners.delete(changed);
}

export const useComputerAway = () => useSyncExternalStore(watchComputer, computerAway, () => false);
