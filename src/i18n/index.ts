// English and Spanish. The English text is written where it is used and is also
// the key into the Spanish list (es.ts), so a sentence with no translation does
// not build. "Play|noun" is English "Play" with a different Spanish word.
//
// The language is settled once, when the app starts: changing it reloads, so no
// screen is ever half in each.
import { scoped } from "../profiles";
import { es } from "./es";

export type Key = keyof typeof es;
export type Language = "en" | "es";
export type LanguageChoice = Language | "auto";

const SAVED = "monkey-language";

/** The first of the device's languages that Monkey speaks, else English. */
export function detectLanguage(languages: readonly string[]): Language {
  for (const tag of languages) {
    const found = /^(en|es)\b/i.exec(tag ?? "");
    if (found) return found[1].toLowerCase() as Language;
  }
  return "en";
}

const deviceLanguages = (): readonly string[] =>
  typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language];

export function languageChoice(): LanguageChoice {
  try {
    const saved = window.localStorage.getItem(scoped(SAVED));
    return saved === "en" || saved === "es" ? saved : "auto";
  } catch {
    return "auto";
  }
}

let current: Language | null = null;

export function language(): Language {
  if (!current) {
    const chosen = typeof window === "undefined" ? "auto" : languageChoice();
    current = chosen === "auto" ? detectLanguage(deviceLanguages()) : chosen;
  }
  return current;
}

/** For dates and numbers: the device's own flavour of the language, if it has one. */
export function locale(): string {
  const mine = language();
  return deviceLanguages().find((tag) => tag?.toLowerCase().startsWith(mine)) ?? (mine === "es" ? "es-US" : "en-US");
}

export function setLanguageChoice(choice: LanguageChoice) {
  try {
    if (choice === "auto") window.localStorage.removeItem(scoped(SAVED));
    else window.localStorage.setItem(scoped(SAVED), choice);
  } catch {
    return;
  }
  window.location.reload();
}

export type Values = Record<string, string | number>;

const fill = (text: string, values?: Values) =>
  values ? text.replace(/\{(\w+)\}/g, (all, name) => (name in values ? String(values[name]) : all)) : text;

const english = (key: string) => key.replace(/\|[a-z ]+$/, "");

/** The sentence in the listener's language. */
export function tr(key: Key, values?: Values): string {
  return fill(language() === "es" ? es[key] : english(key), values);
}

/** One or many: the right sentence for a count, which it can show as {n}. */
export function trn(n: number, one: Key, many: Key, values?: Values): string {
  return tr(n === 1 ? one : many, { n: n.toLocaleString(locale()), ...values });
}

/**
 * Text that arrives already written, such as an error from the server: put into
 * the listener's language when it is one we know, and left alone when not.
 */
export function said(text: string): string {
  return language() === "es" ? ((es as Record<string, string>)[text] ?? text) : text;
}
