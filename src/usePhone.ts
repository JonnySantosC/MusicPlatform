import { useSyncExternalStore } from "react";
import { HANDHELD } from "./platform";

/** A phone held either way: not a tablet, and not a narrow window on a computer. */
const SMALL = "(max-width: 599px), (max-height: 599px)";

const watch = (changed: () => void) => {
  const query = window.matchMedia(SMALL);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

export function usePhone(): boolean {
  return useSyncExternalStore(watch, () => HANDHELD && window.matchMedia(SMALL).matches);
}
