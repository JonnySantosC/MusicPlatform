// "My Flow": one button for an endless mix of your favourites and new songs.
import { usePlayerStore } from "./store/player";
import { knownTracks, topArtists } from "./store/library";
import { flowMix } from "./picking";
import { shuffled } from "./utils/list";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { fetchRadio } from "./radio";

export async function playFlow() {
  void audioEngine.unlock(); // while the click still counts
  const state = usePlayerStore.getState();
  const tune = state.flowTune;
  const liked = shuffled(
    state.favoriteTracks.filter((t) => state.favorites.includes(t.id))
  ).slice(0, tune === "familiar" ? 24 : tune === "balanced" ? 12 : 200);
  // Your most played songs, for the familiar side (and to leave out of Discover).
  const known = knownTracks(state);
  const played = tune === "balanced" ? [] : shuffled(
    Object.entries(state.playCounts)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, tune === "familiar" ? 40 : 500)
      .flatMap(([id]) => known.get(id) ?? [])
  );
  const artists = topArtists(state, tune === "discover" ? 8 : 4);
  const seeds = artists.length
    ? shuffled(artists)
        .slice(0, tune === "discover" ? 3 : 2)
        .map((a) => (tune === "discover" ? `songs like ${a}` : `${a} mix`))
    : ["popular music mix"];

  const mixes = await Promise.allSettled(seeds.map(fetchRadio));
  const fresh = shuffled(mixes.flatMap((m) => (m.status === "fulfilled" ? m.value : [])));

  if (usePlayerStore.getState().playMix(flowMix(tune, liked, played, fresh))) pushToast("Your Flow is playing", "success");
  else pushToast("Could not build your Flow. Check your connection.", "warn");
}
