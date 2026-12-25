// Fetches the song you are likely to press before you press it, so it starts at
// once. Never on mobile data, and not with "Preload next track" switched off.
import { computerAway } from "./computerAway";
import { onMobileData } from "./dataSaver";
import { songAddress, usePlayerStore, type Track } from "./store/player";

export function warm(track: Track | undefined) {
  if (!track || track.source !== "youtube" || !navigator.onLine || computerAway() || onMobileData()) return;
  const state = usePlayerStore.getState();
  if (!state.preloadNext || state.dataSaver === "always" || state.offlineOnly || state.offlineTracks[track.id]) return;
  const address = songAddress(track.audioUrl);
  if (!address.startsWith("/api/stream/")) return;
  void fetch(`${address}${address.includes("?") ? "&" : "?"}warm=1`).catch(() => {});
}

/** The first few of a list just shown: the ones most often pressed. */
export function warmFirst(tracks: Track[], count = 2) {
  tracks.filter((t) => t.source === "youtube").slice(0, count).forEach(warm);
}
