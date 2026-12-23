// Saving a moment in a song, episode or chapter, and going back to it.
import { usePlayerStore, type Bookmark } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { formatTime } from "./utils/time";
import { pushToast } from "./utils/toast";

export function bookmarkNow() {
  const state = usePlayerStore.getState();
  const track = state.tracks[state.currentIndex];
  if (!track) return;
  if (track.source === "radio") return pushToast("Live radio has no moment to come back to.", "info");
  const at = Math.floor(state.progress);
  if (state.addBookmark(track, at)) pushToast(`Bookmarked ${formatTime(at)}. You will find it in Library.`, "success");
  else pushToast("That moment is already bookmarked.", "info");
}

export function playBookmark({ track, at }: Bookmark) {
  void audioEngine.unlock();
  usePlayerStore.getState().playTrackNow(track);
  audioEngine.seek(at);
}
