// The DJ: plays your Flow and says a few words between songs, using the voice
// built into your device. Nothing is sent anywhere.
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";
import { djLine } from "./ai/djLine";
import { audioEngine } from "./audio/audioEngine";
import { playFlow } from "./flow";
import { pushToast } from "./utils/toast";
import "./android";
import { tr, locale } from "./i18n"; // declares window.MonkeyAndroid

export const djSupported = () =>
  typeof window.speechSynthesis !== "undefined" || Boolean(window.MonkeyAndroid);

const EVERY = 3; // songs between comments

/** Turns the music back up if the phone's voice never says it has finished. */
let quiet = 0;
/** Goes up each time the DJ is started or stopped, so only the latest press counts. */
let turn = 0;

function say(text: string) {
  if (window.MonkeyAndroid) {
    window.MonkeyAndroid.speak(text);
    audioEngine.duck(true);
    window.clearTimeout(quiet);
    const done = () => {
      window.clearTimeout(quiet);
      audioEngine.duck(false);
    };
    window.monkeySpoke = done;
    // Longer than the slowest voice should need.
    quiet = window.setTimeout(done, 4000 + text.length * 90);
    return;
  }
  window.speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = locale();
  words.onstart = () => audioEngine.duck(true);
  words.onend = words.onerror = () => audioEngine.duck(false);
  window.speechSynthesis.speak(words);
}

let unsubscribe: (() => void) | null = null;

export function stopDj() {
  turn += 1;
  window.clearTimeout(quiet);
  unsubscribe?.();
  unsubscribe = null;
  window.speechSynthesis?.cancel();
  window.MonkeyAndroid?.stopSpeaking();
  audioEngine.duck(false);
  useUiStore.getState().setDjOn(false);
}

export async function startDj() {
  if (!djSupported()) {
    pushToast(tr("This browser has no voice for the DJ."), "warn");
    return;
  }
  stopDj();
  const mine = turn;
  const started = await playFlow();
  // Pressed again, switched off, or something else chosen while the mix was made.
  if (!started || mine !== turn) return;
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
    // A song counts its play once it is heard, which is sometimes already now
    // (after a crossfade) and sometimes not yet.
    const latest = state.playHistory[0];
    const counted = latest?.id === track.id && Date.now() - latest.at < 15_000;
    const plays = Math.max(0, (state.playCounts[track.id]?.count ?? 0) - (counted ? 1 : 0));
    say(djLine(track, { plays, liked: state.favorites.includes(track.id), first, now: Date.now() }));
    first = false;
  };
  unsubscribe = usePlayerStore.subscribe(comment);
  comment();
}
