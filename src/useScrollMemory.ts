// Each page opens at its top. The main pages come back to where you left them.
import { useCallback, useLayoutEffect, useRef } from "react";
import { useUiStore } from "./store/ui";

/** One thing's page (a playlist, an artist, an album, a show) always starts at the top. */
const OWN = new Set(["playlist", "artist", "album"]);

export function useScrollMemory() {
  const key = useUiStore((s) => {
    if (s.view === "discover") return s.showId ? `show:${s.showId}` : `discover:${s.discoverTab}`;
    // A search asked for from elsewhere is a new page, not the one left before.
    if (s.view === "search") return `search:${s.searchRequest}`;
    if (s.view === "playlist") return `playlist:${s.playlistId}`;
    if (s.view === "artist") return `artist:${s.artist}`;
    if (s.view === "album") return `album:${s.albumId}`;
    return s.view;
  });
  const places = useRef(new Map<string, number>());
  const current = useRef(key);
  const node = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (current.current === key) return;
    current.current = key;
    // A search asked for before has a number that never comes again.
    if (key.startsWith("search:")) {
      for (const old of places.current.keys()) if (old !== key && old.startsWith("search:")) places.current.delete(old);
    }
    const kept = OWN.has(key.split(":")[0]) || key.startsWith("show:") ? 0 : (places.current.get(key) ?? 0);
    if (node.current) node.current.scrollTop = kept;
  }, [key]);

  const onScroll = useCallback((e: React.UIEvent<HTMLElement>) => {
    // Lists inside the page scroll too; only the page itself counts.
    if (e.target === e.currentTarget) places.current.set(current.current, e.currentTarget.scrollTop);
  }, []);
  const ref = useCallback((el: HTMLElement | null) => {
    node.current = el;
  }, []);

  return { ref, onScroll };
}
