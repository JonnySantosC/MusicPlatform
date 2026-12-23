// Moods and genres: one tap starts a mix of songs.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { GENRES, MOODS, singleSongs, type Mood } from "../moods";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { fetchWithin } from "../utils/apiFetch";
import { shuffled } from "../utils/list";
import { pushToast } from "../utils/toast";

const MOST = 25;

/** False when nothing could be started. */
async function playMood(mood: Mood): Promise<boolean> {
  void audioEngine.unlock(); // while the click still counts
  try {
    const res = await fetchWithin(60_000, `/api/search?q=${encodeURIComponent(mood.query)}&limit=60`);
    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data?.results)) throw new Error("search failed");
    const played = usePlayerStore.getState().playMix(shuffled(singleSongs(data.results)).slice(0, MOST));
    pushToast(played ? `${mood.name} mix started` : "Nothing found for that just now.", played ? "success" : "warn");
    return played;
  } catch {
    pushToast("Could not start the mix. Try again.", "warn");
    return false;
  }
}

export function MoodTiles() {
  const [busy, setBusy] = useState<string | null>(null);

  const start = async (mood: Mood) => {
    setBusy(mood.name);
    await playMood(mood);
    setBusy(null);
  };

  return (
    <>
      {([["Moods", MOODS], ["Genres", GENRES]] as const).map(([title, list]) => (
        <section key={title} aria-label={title} style={{ marginBottom: "18px" }}>
          <h2 className="section-title">{title}</h2>
          <div className="mood-grid">
            {list.map((mood) => (
              <button
                key={mood.name}
                className="mood-tile"
                style={{ "--hue": mood.hue } as React.CSSProperties}
                aria-busy={busy === mood.name}
                disabled={busy !== null}
                onClick={() => void start(mood)}
              >
                {mood.name}
                {busy === mood.name && <Loader2 size={16} className="spin" aria-hidden="true" />}
              </button>
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
