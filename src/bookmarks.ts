// Saving a moment in a song, episode or chapter, and going back to it.
import { usePlayerStore, type Bookmark } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { formatTime } from "./utils/time";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

/** `meant` is the song the request was made about, when it was made a while ago. */
export function bookmarkNow(meant?: unknown) {
  const state = usePlayerStore.getState();
  const track = state.tracks[state.currentIndex];
  if (!track) return;
  if (typeof meant === "string" && meant !== track.id) return pushToast(tr("The song changed, so nothing was bookmarked."), "info");
  if (track.source === "radio") return pushToast(tr("Live radio has no moment to come back to."), "info");
  const at = Math.floor(state.progress);
  if (state.addBookmark(track, at)) pushToast(tr("Bookmarked {value}. You will find it in Library.", { value: formatTime(at) }), "success");
  else pushToast(tr("That moment is already bookmarked."), "info");
}

export function playBookmark({ track, at }: Bookmark) {
  void audioEngine.unlock();
  usePlayerStore.getState().playTrackNow(track);
  audioEngine.seek(at);
}
