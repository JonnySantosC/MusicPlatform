// Screens that play their own clips (the quiz, Samples) keep the player quiet
// while they are open, and let it carry on afterwards.
import { useEffect, useRef, type RefObject } from "react";
import { usePlayerStore } from "./store/player";

/** Returns "let go": call it before starting a song of the player's own from here. */
export function useQuietPlayer(clip: RefObject<HTMLAudioElement | null>) {
  const letGo = useRef<() => void>(() => {});
  useEffect(() => {
    let resume = usePlayerStore.getState().isPlaying;
    usePlayerStore.getState().setIsPlaying(false);
    const stop = usePlayerStore.subscribe((state) => {
      // Media keys and lock screen buttons must not start a song over the clip.
      if (state.isPlaying) queueMicrotask(() => usePlayerStore.getState().setIsPlaying(false));
      if (clip.current) clip.current.volume = state.volume;
    });
    letGo.current = () => {
      resume = false;
      stop();
    };
    return () => {
      stop();
      if (resume) usePlayerStore.getState().setIsPlaying(true);
    };
  }, [clip]);
  return letGo;
}
