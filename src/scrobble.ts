// Sends what you listen to to ListenBrainz (free, open) when you add your
// token in Settings. Private sessions, radio and podcasts are never sent.
import { usePlayerStore } from "./store/player";
import { artistName } from "./store/blocking";
import { loadKeys } from "./keys";

/** A listen counts after half the song or four minutes, whichever is first. */
export const countsAsListen = (progress: number, duration: number) =>
  progress >= 30 && progress >= Math.min(duration > 0 ? duration / 2 : 240, 240);

export function startScrobbling(send: typeof fetch = (...a) => fetch(...a)) {
  let trackId = "";
  let startedAt = 0;
  let sent = false;
  return usePlayerStore.subscribe((state) => {
    const track = state.tracks[state.currentIndex];
    if (!track) return;
    // A new song, or the same one started again from the top.
    if (track.id !== trackId || (sent && state.progress < 2)) {
      trackId = track.id;
      startedAt = Math.floor(Date.now() / 1000);
      sent = false;
    }
    if (sent || state.privateSession || !state.isPlaying) return;
    if (track.source === "radio" || track.source === "podcast") return;
    if (!countsAsListen(state.progress, state.duration || track.duration || 0)) return;
    sent = true;
    const token = loadKeys().listenbrainz;
    if (!token) return;
    void send("https://api.listenbrainz.org/1/submit-listens", {
      method: "POST",
      headers: { Authorization: `Token ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        listen_type: "single",
        payload: [
          {
            listened_at: startedAt,
            track_metadata: { artist_name: artistName(track.artist), track_name: track.title },
          },
        ],
      }),
    }).catch(() => {});
  });
}
