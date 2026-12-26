// Smart Playlists made from rules the listener picks, which fill and keep
// themselves up to date from the library.
import type { Track } from "./store/player";
import { knownTracks, type LibrarySource } from "./store/library";
import { isSpoken } from "./spoken";
import { byName } from "./utils/list";
import { tr, trn } from "./i18n";

/** Each thing a rule can ask about, and the ways it can ask. */
export const OPS = {
  artist: ["has", "not"],
  title: ["has", "not"],
  liked: ["is", "not"],
  downloaded: ["is", "not"],
  plays: ["atLeast", "under"],
  played: ["within", "notWithin", "never"],
  length: ["longer", "shorter"],
} as const;

export type Field = keyof typeof OPS;
export const FIELDS = Object.keys(OPS) as Field[];

/** What a new rule of each kind starts with. */
export const STARTS: Record<Field, string | number> = { artist: "", title: "", liked: "", downloaded: "", plays: 5, played: 30, length: 4 };

export interface SmartRule {
  field: Field;
  op: string;
  value: string | number;
}

export const ORDERS = ["most", "least", "recent", "title", "artist", "shuffle"] as const;
export type SmartOrder = (typeof ORDERS)[number];

/** 0 is every song that fits. */
export const LIMITS = [25, 50, 100, 200, 0] as const;

export const MOST_RULES = 8;
export const MOST_LISTS = 30;

export interface SmartList {
  id: string;
  name: string;
  match: "all" | "any";
  rules: SmartRule[];
  order: SmartOrder;
  limit: number;
}

const DAY = 86_400_000;

const isText = (rule: SmartRule) => rule.field === "artist" || rule.field === "title";
const needsNumber = (rule: SmartRule) => (rule.field === "plays" || rule.field === "length" || rule.field === "played") && rule.op !== "never";

/** A rule still being written asks nothing yet. */
export function filledIn(rule: SmartRule): boolean {
  if (isText(rule)) return String(rule.value).trim() !== "";
  return !needsNumber(rule) || (rule.value !== "" && Number.isFinite(Number(rule.value)) && Number(rule.value) >= 0);
}

/** "canción" is found by "cancion" too. */
const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

interface Facts {
  liked: Set<string>;
  downloaded: Record<string, unknown>;
  plays: Record<string, { count: number }>;
  last: Map<string, number>;
  now: number;
}

function fits(rule: SmartRule, song: Track, facts: Facts): boolean {
  const value = Number(rule.value);
  switch (rule.field) {
    case "artist":
    case "title": {
      const found = plain(song[rule.field]).includes(plain(String(rule.value).trim()));
      return rule.op === "not" ? !found : found;
    }
    case "liked":
      return facts.liked.has(song.id) === (rule.op === "is");
    case "downloaded":
      return song.id in facts.downloaded === (rule.op === "is");
    case "plays": {
      const count = facts.plays[song.id]?.count ?? 0;
      return rule.op === "atLeast" ? count >= value : count < value;
    }
    case "played": {
      const at = facts.last.get(song.id);
      if (rule.op === "never") return at === undefined && !facts.plays[song.id];
      const recent = at !== undefined && facts.now - at < value * DAY;
      return rule.op === "within" ? recent : !recent;
    }
    case "length": {
      // A length not yet known is neither longer nor shorter.
      if (!song.duration) return false;
      return rule.op === "longer" ? song.duration > value * 60 : song.duration < value * 60;
    }
  }
}

/** FNV-1a: a mixed-up order that stays the same all day. */
function scramble(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return hash >>> 0;
}

/** The songs of a list, as the library stands now. */
export function songsFor(list: SmartList, lib: LibrarySource, now: number, allowed: (track: Track) => boolean = () => true): Track[] {
  const rules = list.rules.filter(filledIn);
  const last = new Map<string, number>();
  for (const { id, at } of lib.playHistory) last.set(id, Math.max(at, last.get(id) ?? 0));
  const facts: Facts = { liked: new Set(lib.favorites), downloaded: lib.offlineTracks, plays: lib.playCounts, last, now };

  let songs = [...knownTracks(lib).values()].filter((t) => t.source !== "radio" && !isSpoken(t) && allowed(t));
  if (rules.length) {
    songs = songs.filter((t) => (list.match === "any" ? rules.some((r) => fits(r, t, facts)) : rules.every((r) => fits(r, t, facts))));
  }

  const count = (t: Track) => lib.playCounts[t.id]?.count ?? 0;
  const at = (t: Track) => last.get(t.id) ?? 0;
  const byTitle = (a: Track, b: Track) => byName(a.title, b.title);
  if (list.order === "shuffle") {
    const day = new Date(now).toDateString();
    const place = new Map(songs.map((t) => [t.id, scramble(`${day}|${list.id}|${t.id}`)]));
    songs.sort((a, b) => place.get(a.id)! - place.get(b.id)!);
  } else {
    songs.sort(
      list.order === "most"
        ? (a, b) => count(b) - count(a) || byTitle(a, b)
        : list.order === "least"
          ? (a, b) => count(a) - count(b) || byTitle(a, b)
          : list.order === "recent"
            ? (a, b) => at(b) - at(a) || byTitle(a, b)
            : list.order === "artist"
              ? (a, b) => byName(a.artist, b.artist) || byTitle(a, b)
              : byTitle
    );
  }
  return list.limit > 0 ? songs.slice(0, list.limit) : songs;
}

function describe(rule: SmartRule): string {
  const n = Number(rule.value);
  const value = String(rule.value).trim();
  switch (rule.field) {
    case "artist":
      return rule.op === "not" ? tr("Artist without “{value}”", { value }) : tr("Artist has “{value}”", { value });
    case "title":
      return rule.op === "not" ? tr("Title without “{value}”", { value }) : tr("Title has “{value}”", { value });
    case "liked":
      return rule.op === "not" ? tr("Not liked") : tr("Liked songs");
    case "downloaded":
      return rule.op === "not" ? tr("Not downloaded") : tr("Downloaded songs");
    case "plays":
      return rule.op === "atLeast" ? trn(n, "Played {n} time or more", "Played {n} times or more") : trn(n, "Played less than {n} time", "Played less than {n} times");
    case "played":
      if (rule.op === "never") return tr("Never played");
      return rule.op === "within"
        ? trn(n, "Played in the last day", "Played in the last {n} days")
        : trn(n, "Not played in the last day", "Not played in the last {n} days");
    case "length":
      return rule.op === "longer" ? tr("Longer than {n} min", { n }) : tr("Shorter than {n} min", { n });
  }
}

/** The start of a new list. */
export function newSmartList(): SmartList {
  return {
    id: `my-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: "",
    match: "all",
    rules: [{ field: "artist", op: "has", value: "" }],
    order: "most",
    limit: 50,
  };
}

/** A list's rules in words, for under its name. */
export function describeRules(list: SmartList): string {
  const parts = list.rules.filter(filledIn).map(describe);
  if (!parts.length) return tr("Every song");
  return parts.join(list.match === "any" ? ` ${tr("or")} ` : " · ");
}
