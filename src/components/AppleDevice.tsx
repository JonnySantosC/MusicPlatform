// The parts of Aura that only iPhones and iPads see.

import { useState } from "react";
import { Share, Smartphone, X } from "lucide-react";
import { IOS, onHomeScreen } from "../platform";
import { usePlayerStore } from "../store/player";

const DISMISSED = "aura-ios-hint";

/** In Safari: how to get Aura on the Home Screen, where it fills the screen. */
export function HomeScreenHint() {
  const [show, setShow] = useState(() => IOS && !onHomeScreen() && localStorage.getItem(DISMISSED) !== "1");
  if (!show) return null;
  return (
    <div className="ios-hint liquid-glass-ios" role="note">
      <Share size={18} aria-hidden="true" />
      <span>
        For the full app: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
      </span>
      <button
        className="btn-glass ios-hint-close"
        aria-label="Dismiss"
        onClick={() => {
          setShow(false);
          try {
            localStorage.setItem(DISMISSED, "1");
          } catch {
            // storage full: it is offered again next time
          }
        }}
      >
        <X size={15} />
      </button>
    </div>
  );
}

/** Settings: keep playing with the screen locked, or have the effects. */
export function AppleSettings() {
  const iosEffects = usePlayerStore((s) => s.iosEffects);
  if (!IOS) return null;
  return (
    <section
      className="glass-panel"
      aria-label="iPhone and iPad"
      style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "10px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
        <Smartphone size={18} /> iPhone and iPad
      </div>
      <button
        className={`btn-glass ${iosEffects ? "btn-glass-active" : ""}`}
        aria-pressed={iosEffects}
        style={{ padding: "10px 14px", borderRadius: "12px", fontWeight: 700 }}
        onClick={() => {
          usePlayerStore.getState().setIosEffects(!iosEffects);
          // The sound is wired up once: start again with the new wiring.
          window.setTimeout(() => window.location.reload(), 200);
        }}
      >
        Equalizer: {iosEffects ? "On" : "Off"}
      </button>
      <p style={{ fontSize: "0.76rem", opacity: 0.75, margin: 0 }}>
        Off keeps music playing with the screen locked or while you use other apps. On adds the equalizer,
        effects and crossfade, but iOS then stops the sound when the screen locks. The full screen
        animation follows the beat either way. Volume follows the buttons on the side of your device.
      </p>
    </section>
  );
}
