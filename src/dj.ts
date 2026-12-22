// The DJ: plays your Flow and says a few words between songs, using the voice
// built into your device. Nothing is sent anywhere.
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";
import { djLine } from "./ai/djLine";
import { audioEngine } from "./audio/audioEngine";
import { playFlow } from "./flow";
import { pushToast } from "./utils/toast";

declare global {
  interface Window {
    /** Provided by the Android app, whose web view has no speech of its own. */
    AuraAndroid?: {
      speak?(text: string): void;
      stopSpeaking?(): void;
    };
  }
}

export const djSupported = () =>
  typeof window.speechSynthesis !== "undefined" || Boolean(window.AuraAndroid?.speak);

const EVERY = 3; // songs between comments

function say(text: string) {
  if (window.AuraAndroid?.speak) {
    window.AuraAndroid.speak(text);
    audioEngine.duck(true);
    window.setTimeout(() => audioEngine.duck(false), 1500 + text.length * 60);
    return;
  }
  window.speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = "en-US";
  words.onstart = () => audioEngine.duck(true);
  words.onend = words.onerror = () => audioEngine.duck(false);
  window.speechSynthesis.speak(words);
}

let unsubscribe: (() => void) | null = null;

export function stopDj() {
  unsubscribe?.();
  unsubscribe = null;
  window.speechSynthesis?.cancel();
  window.AuraAndroid?.stopSpeaking?.();
  audioEngine.duck(false);
  useUiStore.getState().setDjOn(false);
}

export async function startDj() {
  if (!djSupported()) {
    pushToast("This browser has no voice for the DJ.", "warn");
    return;
  }
  stopDj();
  await playFlow();
  if (!usePlayerStore.getState().isPlaying) return;
  useUiStore.getState().setDjOn(true);

  let spokenFor = "";
  let sinceComment = 0;
  let first = true;
  const comment = () => {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    if (!track || !state.isPlaying || track.id === spokenFor) return;
    spokenFor = track.id;
    if (!first && ++sinceComment < EVERY) return;
    sinceComment = 0;
    // This song may already count one play from just now.
    const plays = Math.max(0, (state.playCounts[track.id]?.count ?? 0) - 1);
    say(djLine(track, { plays, liked: state.favorites.includes(track.id), first, now: Date.now() }));
    first = false;
  };
  unsubscribe = usePlayerStore.subscribe(comment);
  comment();
}
