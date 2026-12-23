// Starts a mix for a mood or genre.
import { usePlayerStore } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { singleSongs, type Mood } from "./moods";
import { fetchWithin } from "./utils/apiFetch";
import { shuffled } from "./utils/list";
import { pushToast } from "./utils/toast";

const MOST = 25;

/** False when nothing could be started. */
export async function playMood(mood: Mood): Promise<boolean> {
  void audioEngine.unlock(); // while the click still counts
  try {
    const res = await fetchWithin(60_000, `/api/search?q=${encodeURIComponent(mood.query)}&limit=60`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data?.results)) throw new Error("search failed");
    const played = usePlayerStore.getState().playMix(shuffled(singleSongs(data.results)).slice(0, MOST));
    if (played) usePlayerStore.getState().rememberPlace({ type: "mood", id: mood.name, name: mood.name });
    pushToast(played ? `${mood.name} mix started` : "Nothing found for that just now.", played ? "success" : "warn");
    return played;
  } catch {
    pushToast("Could not start the mix. Try again.", "warn");
    return false;
  }
}
