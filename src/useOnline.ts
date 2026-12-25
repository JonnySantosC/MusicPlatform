// Whether new things can be fetched: a connection, and the computer to ask.
import { useSyncExternalStore } from "react";
import { computerAway, watchComputer } from "./computerAway";

function watch(changed: () => void) {
  window.addEventListener("online", changed);
  window.addEventListener("offline", changed);
  const stop = watchComputer(changed);
  return () => {
    window.removeEventListener("online", changed);
    window.removeEventListener("offline", changed);
    stop();
  };
}

export const useOnline = () => useSyncExternalStore(watch, () => navigator.onLine && !computerAway(), () => true);
