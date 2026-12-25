// Lyric translation. Chrome translates on this computer for free; elsewhere
// the server asks MyMemory, which has a small free daily allowance.

import { fetchWithin } from "./utils/apiFetch";
import { tr, language } from "./i18n";

interface TranslatorInstance {
  translate(text: string): Promise<string>;
}
declare global {
  interface Window {
    Translator?: {
      availability(pair: { sourceLanguage: string; targetLanguage: string }): Promise<string>;
      create(pair: { sourceLanguage: string; targetLanguage: string }): Promise<TranslatorInstance>;
    };
    LanguageDetector?: {
      create(): Promise<{ detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]> }>;
    };
  }
}

const SCRIPTS: [RegExp, string][] = [
  [/[\u3040-\u30ff]/, "ja"],
  [/[\uac00-\ud7af]/, "ko"],
  [/[\u4e00-\u9fff]/, "zh"],
  [/[\u0400-\u04ff]/, "ru"],
  [/[\u0600-\u06ff]/, "ar"],
  [/[\u0370-\u03ff]/, "el"],
  [/[\u0590-\u05ff]/, "he"],
  [/[\u0e00-\u0e7f]/, "th"],
  [/[\u0900-\u097f]/, "hi"],
];

// Very common words that give a Latin-script language away.
const WORDS: Record<string, string[]> = {
  en: ["the", "you", "and", "i'm", "my", "to", "it", "me", "your", "is"],
  es: ["que", "de", "el", "la", "yo", "mi", "tu", "por", "no", "con", "te"],
  fr: ["je", "tu", "le", "les", "est", "pas", "que", "des", "moi", "mon"],
  pt: ["que", "não", "você", "eu", "meu", "uma", "com", "pra", "minha"],
  it: ["che", "non", "sono", "il", "gli", "mio", "per", "una", "sei"],
  de: ["ich", "du", "und", "nicht", "das", "der", "ist", "mein", "dich"],
};

export function guessLanguage(text: string): string {
  for (const [pattern, language] of SCRIPTS) if (pattern.test(text)) return language;
  const words = text.toLowerCase().split(/[^\p{L}']+/u);
  let best = "en";
  let score = 0;
  for (const [language, common] of Object.entries(WORDS)) {
    const hits = words.filter((w) => common.includes(w)).length;
    if (hits > score) [best, score] = [language, hits];
  }
  return best;
}

async function detect(text: string) {
  try {
    if (window.LanguageDetector) {
      const [top] = await (await window.LanguageDetector.create()).detect(text);
      if (top && top.confidence > 0.6) return top.detectedLanguage;
    }
  } catch {
    // fall back to the simple guess
  }
  return guessLanguage(text);
}


/**
 * English or Spanish: the one Monkey Music is set to, or the other one when the
 * words are already in it.
 */
export function translationTarget(from: string, mineNow: string = language()): "en" | "es" {
  const mine = mineNow === "es" ? "es" : "en";
  if (from !== mine) return mine;
  return mine === "en" ? "es" : "en";
}

/** The answer, or an error when it takes longer than someone would wait. */
function soon<T>(work: Promise<T>, ms = 20_000): Promise<T> {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => fail(new Error("slow")), ms);
    work.then(done, fail).finally(() => clearTimeout(timer));
  });
}

const cache = new Map<string, string[]>();

/** Translates each line into English or Spanish. Throws with a message fit to show. */
export async function translateLyrics(
  lines: string[],
  /** Called when this device cannot translate and the words are sent away. */
  onOnline?: () => void
): Promise<string[]> {
  const sample = lines.join("\n");
  let from = await detect(sample);
  const to = translationTarget(from);
  const key = `${to}:${sample}`;
  const done = cache.get(key);
  if (done) return done;

  let result: string[] | null = null;
  const pair = { sourceLanguage: from, targetLanguage: to };
  try {
    if (window.Translator && (await window.Translator.availability(pair)) !== "unavailable") {
      // A language pack still downloading can take minutes: not waited for.
      const translator = await soon(window.Translator.create(pair));
      result = [];
      for (const line of lines) result.push(line.trim() ? await translator.translate(line) : "");
    }
  } catch {
    result = null; // for example the language pack could not download
  }

  if (!result) {
    if (from === "he") from = "iw"; // the code MyMemory knows
    onOnline?.();
    const res = await fetchWithin(60_000, "/api/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lines, from, to }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !Array.isArray(data?.lines)) throw new Error(data?.error || tr("Translation is unavailable."));
    result = data.lines as string[];
  }
  cache.set(key, result);
  if (cache.size > 20) cache.delete(cache.keys().next().value!);
  return result;
}
