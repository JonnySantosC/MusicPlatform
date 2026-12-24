// Speak a search instead of typing it. The Android app opens the phone's own
// voice box; a browser uses its built-in recognition, which it offers only on
// the computer itself or over https. Either way the words are worked out by the
// phone's or browser's maker.
import { language } from "./i18n";

interface Recognition {
  lang: string;
  maxAlternatives: number;
  onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort?(): void;
}

const browserVoice = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return window.isSecureContext ? (w.SpeechRecognition ?? w.webkitSpeechRecognition) : undefined;
};

export const voiceSupported = () => Boolean(window.MonkeyAndroid ? window.MonkeyAndroid.voiceSearch : browserVoice());

/** The language to listen for: the one the app is shown in. */
export const voiceLanguage = () => {
  const own = navigator.languages?.find((l) => l.toLowerCase().startsWith(`${language()}-`));
  return own ?? (language() === "es" ? "es-US" : "en-US");
};

/** What went wrong: nothing to hear with, not allowed, or nothing heard. */
export type VoiceFailure = "unavailable" | "blocked" | "silent";

/**
 * Listens once. Returns a way to call it off: after that neither answer comes,
 * so words worked out late never take the place of what was typed meanwhile.
 */
export function listen(heard: (text: string) => void, failed: (why: VoiceFailure) => void): () => void {
  if (window.MonkeyAndroid) {
    // Android answers null when there is no voice box, "" when it was closed.
    const answer = (text: string | null) => {
      delete window.monkeyHeard;
      if (text === null) failed("unavailable");
      else if (text.trim()) heard(text.trim());
      else failed("silent");
    };
    window.monkeyHeard = answer;
    window.MonkeyAndroid.voiceSearch!(voiceLanguage());
    return () => {
      if (window.monkeyHeard === answer) delete window.monkeyHeard;
    };
  }
  const Recognizer = browserVoice();
  if (!Recognizer) {
    failed("unavailable");
    return () => {};
  }
  const recognition = new Recognizer();
  recognition.lang = voiceLanguage();
  recognition.maxAlternatives = 1;
  let done = false;
  const fail = (why: VoiceFailure) => {
    if (!done) failed(why);
    done = true;
  };
  recognition.onresult = (e) => {
    const text = e.results[0]?.[0]?.transcript.trim();
    if (!text || done) return;
    done = true;
    heard(text);
  };
  recognition.onerror = (e) =>
    fail(e.error === "not-allowed" ? "blocked" : e.error === "no-speech" || e.error === "aborted" ? "silent" : "unavailable");
  recognition.onend = () => fail("silent");
  try {
    recognition.start();
  } catch {
    fail("unavailable");
  }
  return () => {
    done = true;
    recognition.abort?.();
  };
}
