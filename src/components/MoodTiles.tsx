// Moods and genres: one tap starts a mix of songs.
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { GENRES, MOODS, type Mood } from "../moods";
import { playMood } from "../playMood";
import { tr } from "../i18n";

export function MoodTiles() {
  const [busy, setBusy] = useState<string | null>(null);

  const start = async (mood: Mood) => {
    setBusy(mood.name);
    await playMood(mood);
    setBusy(null);
  };

  return (
    <>
      {([[tr("Moods"), MOODS], [tr("Genres"), GENRES]] as const).map(([title, list]) => (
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
