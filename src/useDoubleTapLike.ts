// Two taps on the big cover like the song, with a heart to show it. It never
// takes a like away: the heart button does that.
import { useRef, useState } from "react";
import { usePlayerStore, type Track } from "./store/player";

const WITHIN_MS = 320;

export function useDoubleTapLike(track: Track | undefined) {
  const last = useRef(0);
  const [pop, setPop] = useState<{ n: number; id: string }>({ n: 0, id: "" });

  const onTap = () => {
    const now = Date.now();
    const twice = now - last.current < WITHIN_MS;
    last.current = twice ? 0 : now;
    if (!twice || !track || track.source === "radio") return;
    if (!usePlayerStore.getState().favorites.includes(track.id)) usePlayerStore.getState().toggleFavorite(track);
    setPop((p) => ({ n: p.n + 1, id: track.id }));
  };

  // The next song does not replay the heart of the last one.
  return { pop: pop.id === track?.id ? pop.n : 0, onTap };
}
