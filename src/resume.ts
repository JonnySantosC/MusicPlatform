// Remembers where you were in a song, so reopening Monkey Music carries on from there.
// Kept in its own key: it changes every few seconds, the library does not.
import { scoped } from "./profiles";
const KEY = scoped("monkey-music-resume");

export function saveResume(id: string, position: number) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ id, position }));
  } catch {
    // storage full: resuming is only a convenience
  }
}

/** Where to restart this song, or 0 for the beginning. */
export function loadResume(id: string | undefined): number {
  if (!id || typeof window === "undefined") return 0;
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return saved?.id === id && Number.isFinite(saved.position) && saved.position > 0 ? saved.position : 0;
  } catch {
    return 0;
  }
}
