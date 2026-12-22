// "My Flow": one button for an endless mix of your favourites and new songs.
import { usePlayerStore, type Track } from "./store/player";
import { topArtists } from "./store/library";
import { uniqueById } from "./store/sanitize";
import { shuffled } from "./utils/list";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { fetchRadio } from "./radio";

export async function playFlow() {
  void audioEngine.unlock(); // while the click still counts
  const state = usePlayerStore.getState();
  const favourites = shuffled(
    state.favoriteTracks.filter((t) => state.favorites.includes(t.id))
  ).slice(0, 12);
  const artists = topArtists(state, 4);
  const seeds = artists.length ? shuffled(artists).slice(0, 2).map((a) => `${a} mix`) : ["popular music mix"];

  const mixes = await Promise.allSettled(seeds.map(fetchRadio));
  const fresh = shuffled(mixes.flatMap((m) => (m.status === "fulfilled" ? m.value : [])));

  // Alternate something you know with something new.
  const blend: Track[] = [];
  for (let i = 0; i < Math.max(favourites.length, fresh.length); i++) {
    if (favourites[i]) blend.push(favourites[i]);
    if (fresh[i]) blend.push(fresh[i]);
  }
  if (usePlayerStore.getState().playMix(uniqueById(blend))) pushToast("Your Flow is playing", "success");
  else pushToast("Could not build your Flow. Check your connection.", "warn");
}
