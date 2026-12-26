import { cleanTrim, type Trim } from "../trim";
import { BACKDROP_CHOICES, COLOR_CHOICES, INTENSITY_CHOICES, SCENES } from "../visualizer/options";
import { LYRIC_SIZES } from "../lyricSize";
import { MOST_PLACES, type Place } from "../places";
import type { Album } from "../discover";
import { isHomeCard } from "../homeCards";
import { isCover } from "../cover";
// Everything read from localStorage or a backup file passes through here, so a
// damaged or hand-edited value can never reach the player or the audio graph.
import { artistKey, type BlockedSong } from "./blocking";
import type { Bookmark, EQPreset, FollowedShow, Pin, PlayHistoryEntry, Playlist, Track } from "./player";
import { tr } from "../i18n";
import { FIELDS, LIMITS, MOST_LISTS, MOST_RULES, OPS, ORDERS, STARTS, type Field, type SmartList, type SmartRule } from "../smartRules";

export const REMOVED_DEMO_IDS = new Set(["sample-1mb", "sample-3mb", "sample-10mb"]);
export const MAX_HISTORY = 3000;
export const MAX_PINS = 12;
export const MAX_BOOKMARKS = 200;
export const MAX_SEARCHES = 8;
export const MAX_EQ_PRESETS = 20;
export const MAX_EQ_NAME = 30;
// Music videos can open with minutes of story before the song.
export const MAX_LYRIC_OFFSET = 600;
const MAX_LYRIC_SONGS = 1000;

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const str = (v: unknown) => (typeof v === "string" ? v : undefined);
const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
const num = (v: unknown, min: number, max: number) =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : undefined;

// Saved text is kept short, so one odd feed cannot fill all the storage.
const MAX_ADDRESS = 4000;
const name = (v: unknown, fallback: string) => str(v)?.slice(0, 300) || fallback;
const address = (v: unknown) => {
  const text = str(v) ?? "";
  return text.length > MAX_ADDRESS ? "" : text;
};

/** The value, if it is one of the choices. */
const oneOf = <T extends string>(value: unknown, choices: readonly T[]) => choices.find((c) => c === value);

export function makePlaylistId() {
  return `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function uniqueById<T extends { id: string }>(list: T[]): T[] {
  const seen = new Set<string>();
  return list.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

export function toTrack(v: unknown): Track | null {
  if (!isObj(v)) return null;
  const id = str(v.id);
  const audioUrl = str(v.audioUrl);
  if (!id || !audioUrl || REMOVED_DEMO_IDS.has(id)) return null;
  if (id.length > MAX_ADDRESS || audioUrl.length > MAX_ADDRESS) return null;

  const track: Track = {
    id,
    audioUrl,
    title: name(v.title, "Untitled"),
    artist: name(v.artist, "Unknown Artist"),
    coverUrl: address(v.coverUrl),
  };
  const duration = num(v.duration, 0, Number.MAX_SAFE_INTEGER);
  if (duration !== undefined) track.duration = duration;
  const quality = str(v.quality);
  if (quality) track.quality = quality.slice(0, 30);
  if (["youtube", "local", "archive", "radio", "podcast"].includes(v.source as string)) {
    track.source = v.source as Track["source"];
  }
  // Internet Archive items are streamed, never stored (older versions said so).
  const cached = bool(v.cached);
  if (cached !== undefined) track.cached = track.source === "archive" ? false : cached;
  return track;
}

export function toTracks(v: unknown): Track[] {
  if (!Array.isArray(v)) return [];
  return uniqueById(v.map(toTrack).filter((t): t is Track => t !== null));
}

function toHistory(v: unknown): PlayHistoryEntry[] {
  if (!Array.isArray(v)) return [];
  const out: PlayHistoryEntry[] = [];
  for (const item of v) {
    if (!isObj(item)) continue;
    const id = str(item.id);
    const at = num(item.at, 0, Number.MAX_SAFE_INTEGER);
    if (id && at !== undefined && !REMOVED_DEMO_IDS.has(id)) out.push({ id, at });
    if (out.length >= MAX_HISTORY) break;
  }
  return out;
}

function toPlaylists(v: unknown): Playlist[] {
  if (!Array.isArray(v)) return [];
  return uniqueById(
    v.filter(isObj).map((p) => ({
      id: str(p.id) || makePlaylistId(),
      name: name(p.name, tr("Playlist")),
      tracks: toTracks(p.tracks),
      ...(str(p.folder)?.trim() ? { folder: str(p.folder)!.trim().slice(0, 40) } : {}),
      ...(isCover(p.cover) ? { cover: p.cover } : {}),
      ...(str(p.about)?.trim() ? { about: str(p.about)!.trim().slice(0, 300) } : {}),
      ...(p.noTaste === true ? { noTaste: true } : {}),
      ...(p.keep === true ? { keep: true } : {}),
    }))
  );
}

function toBookmarks(v: unknown): Bookmark[] {
  if (!Array.isArray(v)) return [];
  const marks = v.filter(isObj).flatMap((b) => {
    const track = toTrack(b.track);
    const at = num(b.at, 0, 10_000_000);
    const id = str(b.id)?.slice(0, 100);
    return track && id && at !== undefined ? [{ id, at, made: num(b.made, 0, Number.MAX_SAFE_INTEGER) ?? 0, track }] : [];
  });
  return uniqueById(marks).slice(0, MAX_BOOKMARKS);
}

type PlayCounts = Record<string, { count: number; title: string; artist: string }>;

function toPlayCounts(v: unknown): PlayCounts {
  const out: PlayCounts = {};
  if (!isObj(v)) return out;
  for (const [id, info] of Object.entries(v)) {
    if (!isObj(info) || REMOVED_DEMO_IDS.has(id)) continue;
    const count = num(info.count, 0, Number.MAX_SAFE_INTEGER);
    if (!count) continue;
    out[id] = {
      count,
      title: name(info.title, "Untitled"),
      artist: name(info.artist, "Unknown Artist"),
    };
  }
  return out;
}

function toTrackRecord(v: unknown): Record<string, Track> {
  const out: Record<string, Track> = {};
  if (!isObj(v)) return out;
  for (const track of toTracks(Object.values(v))) out[track.id] = track;
  return out;
}

const toBands = (v: unknown) =>
  Array.isArray(v) && v.length === 10 && v.every((b) => typeof b === "number" && Number.isFinite(b))
    ? (v as number[]).map((b) => Math.min(12, Math.max(-12, b)))
    : undefined;

function toEqPresets(v: unknown): EQPreset[] {
  if (!Array.isArray(v)) return [];
  const out: EQPreset[] = [];
  for (const item of v) {
    if (!isObj(item)) continue;
    const name = str(item.name)?.trim().slice(0, MAX_EQ_NAME);
    const bands = toBands(item.bands);
    if (!name || !bands || out.some((p) => p.name.toLowerCase() === name.toLowerCase())) continue;
    out.push({ name, bands });
    if (out.length >= MAX_EQ_PRESETS) break;
  }
  return out;
}

function toLyricOffsets(v: unknown): Record<string, number> {
  if (!isObj(v)) return {};
  const entries: [string, number][] = [];
  for (const [id, raw] of Object.entries(v)) {
    const seconds = num(raw, -MAX_LYRIC_OFFSET, MAX_LYRIC_OFFSET);
    if (seconds) entries.push([id, seconds]);
  }
  return Object.fromEntries(entries.slice(-MAX_LYRIC_SONGS));
}

function toTrims(v: unknown): Record<string, Trim> {
  if (!isObj(v)) return {};
  const entries: [string, Trim][] = [];
  for (const [id, raw] of Object.entries(v)) {
    if (!isObj(raw)) continue;
    const trim = cleanTrim(num(raw.start, 0, 36_000), num(raw.end, 0, 36_000));
    if (trim) entries.push([id, trim]);
  }
  return Object.fromEntries(entries.slice(-MAX_LYRIC_SONGS));
}

function toLyricVersions(v: unknown): Record<string, string> {
  if (!isObj(v)) return {};
  const entries = Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string" && e[1].length < 40);
  return Object.fromEntries(entries.slice(-MAX_LYRIC_SONGS));
}

function toBlockedSongs(v: unknown): Record<string, BlockedSong> {
  if (!isObj(v)) return {};
  const entries: [string, BlockedSong][] = [];
  for (const [id, info] of Object.entries(v)) {
    if (!isObj(info)) continue;
    const until = info.until === null ? null : num(info.until, 0, Number.MAX_SAFE_INTEGER);
    if (until === undefined || (until !== null && until <= Date.now())) continue; // snooze over
    entries.push([
      id,
      { title: name(info.title, "Untitled"), artist: name(info.artist, "Unknown Artist"), until },
    ]);
  }
  return Object.fromEntries(entries);
}

const toArtists = (v: unknown) =>
  uniqueById(
    (v as unknown[])
      .filter((name): name is string => typeof name === "string" && artistKey(name) !== "")
      .map((name) => ({ id: artistKey(name), name }))
  ).map((a) => a.name);

function toPins(v: unknown): Pin[] {
  if (!Array.isArray(v)) return [];
  const pins = v.filter(
    (p): p is Pin =>
      isObj(p) && (p.type === "playlist" || p.type === "artist") && typeof p.id === "string" && p.id !== ""
  );
  return uniqueById(pins.map((p) => ({ type: p.type, id: p.id }))).slice(0, MAX_PINS);
}

/** Each id once, of the kind asked for. */
const ids = (v: unknown, like: RegExp) => [...new Set((v as unknown[]).filter((id): id is string => typeof id === "string" && id.length <= 200 && like.test(id)))];

const toSearches = (v: unknown) =>
  [...new Set((v as unknown[]).filter((q): q is string => typeof q === "string" && q.trim() !== ""))]
    .map((q) => q.slice(0, 100))
    .slice(0, MAX_SEARCHES);

function toShows(v: unknown): FollowedShow[] {
  if (!Array.isArray(v)) return [];
  return uniqueById(
    v
      .filter(isObj)
      .filter((s) => typeof s.id === "string" && typeof s.title === "string")
      .map((s) => ({
        id: s.id as string,
        title: name(s.title, "Untitled"),
        author: name(s.author, ""),
        artwork: address(s.artwork),
      }))
  ).slice(-100);
}

function toRules(v: unknown): SmartRule[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter(isObj)
    .filter((r) => FIELDS.includes(r.field as Field) && (OPS[r.field as Field] as readonly string[]).includes(r.op as string))
    .map((r) => ({
      field: r.field as Field,
      op: r.op as string,
      value: typeof r.value === "string" ? r.value.slice(0, 100) : (num(r.value, 0, 100_000) ?? STARTS[r.field as Field]),
    }))
    .slice(0, MOST_RULES);
}

function toSmartLists(v: unknown): SmartList[] {
  if (!Array.isArray(v)) return [];
  return uniqueById(
    v
      .filter(isObj)
      .filter((l) => typeof l.id === "string" && l.id.startsWith("my-") && typeof l.name === "string")
      .map((l) => ({
        id: l.id as string,
        name: name(l.name, "Untitled").slice(0, 100),
        match: l.match === "any" ? ("any" as const) : ("all" as const),
        rules: toRules(l.rules),
        order: oneOf(l.order, ORDERS) ?? "most",
        limit: LIMITS.find((n) => n === l.limit) ?? 50,
      }))
  ).slice(-MOST_LISTS);
}

const PLACE_TYPES: Place["type"][] = ["playlist", "liked", "album", "artist", "mood"];

function toAlbums(v: unknown): Album[] {
  if (!Array.isArray(v)) return [];
  return uniqueById(
    v
      .filter(isObj)
      .filter((a) => typeof a.id === "string" && a.id !== "" && typeof a.title === "string")
      .map((a) => ({
        id: a.id as string,
        title: name(a.title, "Untitled"),
        artist: name(a.artist, ""),
        artwork: address(a.artwork),
        year: str(a.year)?.slice(0, 4) ?? null,
        songs: Math.round(num(a.songs, 0, 1000) ?? 0),
      }))
  ).slice(-300);
}

function toPlaces(v: unknown): Place[] {
  if (!Array.isArray(v)) return [];
  const places = v
    .filter(isObj)
    .filter((p) => PLACE_TYPES.includes(p.type as Place["type"]) && typeof p.id === "string" && p.id !== "")
    .map((p) => {
      const cover = address(p.cover);
      return { type: p.type as Place["type"], id: p.id as string, name: name(p.name, "Untitled"), ...(cover && { cover }) };
    });
  return places.slice(0, MOST_PLACES);
}

/**
 * Returns only the fields that are present and valid. Missing or invalid fields
 * are left out, so the caller's defaults (or current values) stay in place.
 */
export function sanitizePersisted(data: unknown) {
  if (!isObj(data)) return {};

  const list = <T>(v: unknown, convert: (x: unknown) => T) =>
    Array.isArray(v) ? convert(v) : undefined;
  const record = <T>(v: unknown, convert: (x: unknown) => T) =>
    isObj(v) ? convert(v) : undefined;

  const eqBands = toBands(data.eqBands);

  const repeat: "off" | "all" | "one" | undefined =
    data.repeat === "off" || data.repeat === "all" || data.repeat === "one"
      ? data.repeat
      : undefined;

  const currentIndex = num(data.currentIndex, 0, Number.MAX_SAFE_INTEGER);

  const clean = {
    tracks: list(data.tracks, toTracks),
    currentIndex: currentIndex === undefined ? undefined : Math.floor(currentIndex),
    volume: num(data.volume, 0, 1),
    enableBeat: bool(data.enableBeat),
    fluidSensitivity: num(data.fluidSensitivity, 0.4, 2.2),
    normalizeAudio: bool(data.normalizeAudio),
    crossfadeSeconds: num(data.crossfadeSeconds, 0, 10),
    autoplayRadio: bool(data.autoplayRadio),
    shuffle: bool(data.shuffle),
    smartShuffle: bool(data.smartShuffle),
    repeat,
    favorites: list(data.favorites, (v) =>
      [...new Set((v as unknown[]).filter((id): id is string => typeof id === "string"))].filter(
        (id) => !REMOVED_DEMO_IDS.has(id)
      )
    ),
    favoriteTracks: list(data.favoriteTracks, toTracks),
    playlists: list(data.playlists, toPlaylists),
    playCounts: record(data.playCounts, toPlayCounts),
    playHistory: list(data.playHistory, toHistory),
    recentlyPlayed: list(data.recentlyPlayed, toTracks),
    localTracks: list(data.localTracks, toTracks),
    songTrims: record(data.songTrims, toTrims),
    eqBands,
    eqPreset: str(data.eqPreset)?.slice(0, MAX_EQ_NAME),
    customEqPresets: list(data.customEqPresets, toEqPresets),
    lyricOffsets: record(data.lyricOffsets, toLyricOffsets),
    showSpeeds: record(data.showSpeeds, (v) =>
      Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(([, rate]) => typeof rate === "number" && rate >= 0.5 && rate <= 2)
          .slice(-200) as [string, number][]
      )
    ),
    lyricVersions: record(data.lyricVersions, toLyricVersions),
    blockedSongs: record(data.blockedSongs, toBlockedSongs),
    blockedArtists: list(data.blockedArtists, toArtists),
    pins: list(data.pins, toPins),
    followedShows: list(data.followedShows, toShows),
    smartLists: list(data.smartLists, toSmartLists),
    autoEpisodes: list(data.autoEpisodes, (v) => ids(v, /./).slice(-100)),
    autoSaved: list(data.autoSaved, (v) => ids(v, /^pod-/).slice(-500)),
    followedArtists: list(data.followedArtists, (v) => toArtists(v).slice(-200)),
    savedAlbums: list(data.savedAlbums, toAlbums),
    recentPlaces: list(data.recentPlaces, toPlaces),
    hiddenCards: list(data.hiddenCards, (v) => [...new Set((v as unknown[]).filter(isHomeCard))]),
    bookmarks: list(data.bookmarks, toBookmarks),
    tasteSkips: list(data.tasteSkips, (v) => [...new Set((v as unknown[]).filter((id): id is string => typeof id === "string"))].slice(-2000)),
    backgroundStyle: oneOf(data.backgroundStyle, ["spiral", "classic", "off"] as const),
    visualScene: oneOf(data.visualScene, SCENES.map(([id]) => id)),
    visualTint: oneOf(data.visualTint, COLOR_CHOICES.map(([id]) => id)),
    flowTune: oneOf(data.flowTune, ["familiar", "balanced", "discover"] as const),
    visualIntensity: oneOf(data.visualIntensity, INTENSITY_CHOICES.map(([id]) => id)),
    visualLyrics: bool(data.visualLyrics),
    recentSearches: list(data.recentSearches, toSearches),
    monoAudio: bool(data.monoAudio),
    localFolder: str(data.localFolder)?.slice(0, 4096),
    offlineOnly: bool(data.offlineOnly),
    showSpectrum: bool(data.showSpectrum),
    showLyrics: bool(data.showLyrics),
    wordLyrics: bool(data.wordLyrics),
    lyricSize: oneOf(data.lyricSize, LYRIC_SIZES.map(([id]) => id)),
    visualBackdrop: oneOf(data.visualBackdrop, BACKDROP_CHOICES.map(([id]) => id)),
    iosLiquidGlass: bool(data.iosLiquidGlass),
    glassBlur: bool(data.glassBlur),
    glassClarity: num(data.glassClarity, 0, 100),
    compactMode: bool(data.compactMode),
    showTimeLeft: bool(data.showTimeLeft),
    pitchFollows: bool(data.pitchFollows),
    sidebarCollapsed: bool(data.sidebarCollapsed),
    playbackRate: num(data.playbackRate, 0.5, 2),
    reverbMix: num(data.reverbMix, 0, 1),
    stereoPan: num(data.stereoPan, -1, 1),
    preloadNext: bool(data.preloadNext),
    skipSilence: bool(data.skipSilence),
    sleepFadeSeconds: num(data.sleepFadeSeconds, 0, 20),
    offlineTracks: record(data.offlineTracks, toTrackRecord),
    autoOfflineLikes: bool(data.autoOfflineLikes),
    smartDownloads: bool(data.smartDownloads),
    skipTalking: bool(data.skipTalking),
    songForVideos: bool(data.songForVideos),
    iosEffects: bool(data.iosEffects),
    lockLyrics: bool(data.lockLyrics),
    notKept: list(data.notKept, (v) => (v as unknown[]).filter((id): id is string => typeof id === "string").slice(-500)),
    dataSaver: (["off", "mobile", "always"] as const).find((choice) => choice === data.dataSaver),
  };

  return Object.fromEntries(
    Object.entries(clean).filter(([, value]) => value !== undefined)
  ) as { [K in keyof typeof clean]?: NonNullable<(typeof clean)[K]> };
}
