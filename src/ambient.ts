// Background sounds (rain, waves, noise), made on the device: free, and they
// work with no signal. They play alone or under the music, and stop with the
// sleep timer.
import { create } from "zustand";
import { usePlayerStore } from "./store/player";
import { tr } from "./i18n";

export type Sound = "rain" | "waves" | "brown" | "white";
export const SOUNDS: Sound[] = ["rain", "waves", "brown", "white"];

const NAMES: Record<Sound, () => string> = {
  rain: () => tr("Rain"),
  waves: () => tr("Ocean waves"),
  brown: () => tr("Brown noise"),
  white: () => tr("White noise"),
};
export const soundName = (sound: Sound) => NAMES[sound]();

const RATE = 22050;
/** Long enough that the repeat is not heard. */
const SECONDS = 20;
/** The end is blended into the start over this long, so the loop has no click. */
const BLEND = RATE / 2;

/** One loop of a sound, as samples from -1 to 1. */
export function noise(sound: Sound, random: () => number = Math.random): Float32Array {
  const length = RATE * SECONDS;
  const out = new Float32Array(length + BLEND);
  let brown = 0;
  let before = 0;
  let drop = 0;
  for (let i = 0; i < out.length; i++) {
    const white = random() * 2 - 1;
    brown = (brown + 0.02 * white) / 1.02;
    let value: number;
    if (sound === "white") value = white * 0.25;
    else if (sound === "brown") value = brown * 2.8;
    else if (sound === "waves") {
      // Two swells to a loop, each rising and falling away.
      const swell = Math.sin((Math.PI * 2 * i) / length) ** 2;
      value = brown * 3 * (0.15 + 0.85 * swell) + white * 0.05 * swell * swell;
    } else {
      // A hiss with single drops on it.
      if (random() < 0.0015) drop = 0.5 + random() * 0.4;
      value = (white - before) * 0.14 + white * drop * 0.5 + brown * 0.5;
      drop *= 0.965;
    }
    before = white;
    out[i] = Math.max(-1, Math.min(1, value));
  }
  for (let i = 0; i < BLEND; i++) {
    const t = i / BLEND;
    out[i] = out[i] * t + out[length + i] * (1 - t);
  }
  return out.subarray(0, length);
}

/** The samples as a WAV file, which every player can loop. */
export function wav(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  word(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // plain samples
  view.setUint16(22, 1, true); // one channel
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  word(36, "data");
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) view.setInt16(44 + i * 2, samples[i] * 32767, true);
  return buffer;
}

const KEPT = "monkey-ambient-volume";
const savedVolume = () => {
  const value = Number(typeof window === "undefined" ? NaN : window.localStorage.getItem(KEPT) ?? NaN);
  return value >= 0 && value <= 1 ? value : 0.5;
};

export const useAmbient = create<{ sound: Sound | null; volume: number }>(() => ({ sound: null, volume: savedVolume() }));

let element: HTMLAudioElement | null = null;
/** Goes up with each choice: only the latest may say that it failed. */
let turn = 0;
const made = new Map<Sound, string>();

/** Call from a press: a browser lets sound start only then. */
export function playSound(sound: Sound | null) {
  element ??= new Audio();
  element.loop = true;
  const mine = ++turn;
  if (!sound) {
    element.pause();
    useAmbient.setState({ sound: null });
    return;
  }
  let url = made.get(sound);
  if (!url) made.set(sound, (url = URL.createObjectURL(new Blob([wav(noise(sound))], { type: "audio/wav" }))));
  element.src = url;
  element.volume = useAmbient.getState().volume;
  useAmbient.setState({ sound });
  // Choosing another before this one has started rejects this one: that is no failure.
  void element.play()?.catch(() => mine === turn && useAmbient.setState({ sound: null }));
}

export function setSoundVolume(volume: number) {
  if (element) element.volume = volume;
  useAmbient.setState({ volume });
  try {
    window.localStorage.setItem(KEPT, String(volume));
  } catch {
    // Kept for this visit only.
  }
}

// The sleep timer ends these too, also with no music playing.
let sleep: number | undefined;
function followSleepTimer() {
  window.clearTimeout(sleep);
  const { sleepEndsAt } = usePlayerStore.getState();
  if (!sleepEndsAt || !useAmbient.getState().sound) return;
  sleep = window.setTimeout(() => {
    playSound(null);
    const player = usePlayerStore.getState();
    if (!player.isPlaying) player.clearSleepTimer();
  }, Math.max(0, sleepEndsAt - Date.now()));
}
if (typeof window !== "undefined") {
  usePlayerStore.subscribe((s, before) => {
    if (s.sleepEndsAt === before.sleepEndsAt) return;
    // The player clears its timer when it runs out: the sounds still have their turn to come.
    const ranOut = !s.sleepEndsAt && before.sleepEndsAt !== null && Date.now() >= before.sleepEndsAt - 1500;
    if (!ranOut) followSleepTimer();
  });
  useAmbient.subscribe((s, before) => s.sound !== before.sound && followSleepTimer());
}
