// "Play more like this": builds a mix from a seed and starts it.
import { fetchWithin } from "./utils/apiFetch";
import { usePlayerStore, type Track } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

export async function fetchRadio(seed: string): Promise<Track[]> {
  const res = await fetchWithin(45_000, `/api/radio?seed=${encodeURIComponent(seed)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.results)) throw new Error(data?.error || tr("radio failed"));
  return data.results;
}

export async function startRadio(seed: string, label = "your"): Promise<boolean> {
  void audioEngine.unlock(); // while the click still counts
  try {
    const played = usePlayerStore.getState().playMix(await fetchRadio(seed));
    if (played) pushToast(tr("Radio mix from {label} started", { label }), "success");
    else pushToast(tr("No radio results found. Try something else."), "warn");
    return played;
  } catch {
    pushToast(tr("Could not start radio mix. Try again."), "warn");
    return false;
  }
}
