// Fetches the song you are likely to press before you press it, so it starts at
// once. Never on mobile data, and not with "Preload next track" switched off.
import { onMobileData } from "./dataSaver";
import { songAddress, usePlayerStore, type Track } from "./store/player";

export function warm(track: Track | undefined) {
  if (!track || track.source !== "youtube" || !navigator.onLine || onMobileData()) return;
  const state = usePlayerStore.getState();
  if (!state.preloadNext || state.dataSaver === "always" || state.offlineOnly || state.offlineTracks[track.id]) return;
  const address = songAddress(track.audioUrl);
  if (!address.startsWith("/api/stream/")) return;
  void fetch(`${address}${address.includes("?") ? "&" : "?"}warm=1`).catch(() => {});
}
