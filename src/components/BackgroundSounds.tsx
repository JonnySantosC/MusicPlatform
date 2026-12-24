// Rain, waves or noise, alone or under the music.
import { CloudRain } from "lucide-react";
import { playSound, setSoundVolume, soundName, SOUNDS, useAmbient } from "../ambient";
import { IOS } from "../platform";
import { tr } from "../i18n";

export function BackgroundSounds() {
  const { sound, volume } = useAmbient();
  return (
    <section className="ambient glass-panel" aria-label={tr("Background sounds")}>
      <div className="ambient-title">
        <CloudRain size={14} /> {tr("Background sounds")}
      </div>
      <div className="ambient-choices">
        {SOUNDS.map((each) => (
          <button
            key={each}
            type="button"
            className={`btn-glass ${sound === each ? "btn-glass-active" : ""}`}
            aria-pressed={sound === each}
            onClick={() => playSound(sound === each ? null : each)}
          >
            {soundName(each)}
          </button>
        ))}
      </div>
      {/* An iPhone ignores a page's volume: its side buttons do it. */}
      {sound && !IOS && (
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={volume}
          aria-label={tr("Background sound volume")}
          onChange={(e) => setSoundVolume(Number(e.target.value))}
        />
      )}
      <p>{tr("They play on their own or under the music, and the sleep timer ends them.")}</p>
    </section>
  );
}
