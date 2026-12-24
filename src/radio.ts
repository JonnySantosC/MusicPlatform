// "Play more like this": builds a mix from a seed and starts it.
import { usePlayerStore, type Track } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";
import { fetchRadio, fetchSongRadio } from "./station";

export { fetchRadio };

/** "song" is what the station is about, when it is one song. */
export async function startRadio(seed: string, label = "your", song?: Track): Promise<boolean> {
  void audioEngine.unlock(); // while the click still counts
  try {
    const played = usePlayerStore.getState().playMix(await (song ? fetchSongRadio(song) : fetchRadio(seed)));
    if (played) pushToast(tr("Radio mix from {label} started", { label }), "success");
    else pushToast(tr("No radio results found. Try something else."), "warn");
    return played;
  } catch {
    pushToast(tr("Could not start radio mix. Try again."), "warn");
    return false;
  }
}
