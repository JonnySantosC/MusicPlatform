// What the artists you follow have put out lately.
import { useEffect, useState } from "react";
import type { Album } from "./discover";
import { fetchWithin } from "./utils/apiFetch";

/** The server looks up this many artists at a time. */
const BATCH = 8;
const MOST_ASKED = 24;

export function newestFirst(albums: Album[]): Album[] {
  const once = [...new Map(albums.map((a) => [a.id, a])).values()];
  return once.sort((a, b) => String(b.releaseDate ?? "").localeCompare(String(a.releaseDate ?? "")));
}

/** Asked once a day is plenty; kept while the app is open. */
const kept = new Map<string, { at: number; albums: Album[] }>();
const HOURS = 6 * 60 * 60 * 1000;

/** Null while looking. `artists` are asked in the order given. */
export function useReleases(artists: string[]): { albums: Album[] | null; failed: boolean } {
  const key = JSON.stringify(artists.slice(0, MOST_ASKED));
  const [found, setFound] = useState<{ key: string; albums: Album[]; failed: boolean } | null>(null);

  useEffect(() => {
    const names: string[] = JSON.parse(key);
    if (!names.length) return;
    const controller = new AbortController();
    void (async () => {
      const fresh = kept.get(key);
      if (fresh && Date.now() - fresh.at < HOURS) return setFound({ key, albums: fresh.albums, failed: false });
      const albums: Album[] = [];
      let failed = false;
      // One batch at a time: the free service limits how fast it is asked.
      for (let i = 0; i < names.length && !controller.signal.aborted; i += BATCH) {
        const query = names.slice(i, i + BATCH).map((a) => `artist=${encodeURIComponent(a)}`).join("&");
        try {
          const res = await fetchWithin(45_000, `/api/discover/new?${query}`, { signal: controller.signal });
          if (!res.ok) throw new Error("unavailable");
          albums.push(...((await res.json()).albums as Album[]));
        } catch {
          failed = true;
        }
      }
      if (controller.signal.aborted) return;
      const sorted = newestFirst(albums);
      if (!failed) kept.set(key, { at: Date.now(), albums: sorted });
      setFound({ key, albums: sorted, failed });
    })();
    return () => controller.abort();
  }, [key]);

  if (!artists.length) return { albums: [], failed: false };
  return found?.key === key ? found : { albums: null, failed: false };
}
