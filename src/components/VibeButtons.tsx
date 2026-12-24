// "Slowed + reverb" and "sped up", as they are heard all over: the speed and the
// pitch move together, as on a record.
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { miniPillBtn } from "./miniPill";
import { tr } from "../i18n";

export function VibeButtons() {
  const rate = usePlayerStore((s) => s.playbackRate);
  const natural = usePlayerStore((s) => s.pitchFollows);
  const now = natural ? (rate < 1 ? "slowed" : "sped") : rate === 1 ? "normal" : "";
  const options = [
    ["normal", tr("Normal"), null],
    ["slowed", tr("Slowed + Reverb"), "slowed"],
    ["sped", tr("Sped Up"), "sped"],
  ] as const;
  return (
    <div className="vibe-box">
      <strong>{tr("Sound Style")}</strong>
      <div className="vibe-row">
        {options.map(([id, label, vibe]) => (
          <button
            key={id}
            type="button"
            className={`btn-glass ${now === id ? "btn-glass-active" : ""}`}
            aria-pressed={now === id}
            style={miniPillBtn}
            onClick={() => usePlayerStore.getState().setVibe(vibe)}
          >
            {label}
          </button>
        ))}
      </div>
      <span className="vibe-note">{tr("For music. Podcasts and audiobooks keep their own speed.")}</span>
      {audioEngine.direct && (
        <span className="vibe-note">{tr("On iPhone and iPad the reverb needs the Equalizer switched on in Settings. The speed works either way.")}</span>
      )}
    </div>
  );
}
