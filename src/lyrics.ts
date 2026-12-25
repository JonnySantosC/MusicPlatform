// Loading lyrics and working out which line is being sung.
import { useEffect, useMemo, useState } from "react";
import { usePlayerStore, type Track } from "./store/player";
import { tr } from "./i18n";
import { songAudioOf, useSongAudio } from "./songAudio";

export interface LyricLine {
  time: number | null;
  text: string;
  /** Set on an instrumental break (no words): the moment the singing is back. */
  until?: number;
}

/** A stretch without words this long, in seconds, is shown as a break. */
const BREAK = 8;

const NONE: LyricLine[] = [];

/** A line about the file, such as "[ar:Band]" or "[by:Someone]": not words to sing. */
const ABOUT = /^\s*\[(ar|al|ti|au|lr|by|re|tool|ve|length|la|language|id|encoding|offset)\s*:[^\]]*\]\s*$/i;
/** Some files time each word as well ("<00:12.30>"). */
const WORD_STAMP = /<\d{1,3}:\d{2}(?:[.:]\d{1,3})?>/g;

/** Reads timed ("[01:02.50] words") or plain lyrics. */
export function parseLyrics(raw: string): LyricLine[] {
  const out: LyricLine[] = [];
  // Timed lines without words: where the singing stops.
  const silent: number[] = [];
  const stamp = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
  // "[offset:500]": every line is due that many thousandths of a second sooner.
  const shift = Number(/^\s*\[offset:\s*([+-]?\d+)\s*\]/im.exec(raw)?.[1] ?? 0) / 1000;

  for (const rawLine of raw.split(/\r?\n/)) {
    if (ABOUT.test(rawLine)) continue;
    const matches = [...rawLine.matchAll(stamp)];
    const text = rawLine.replace(stamp, "").replace(WORD_STAMP, "").replace(/\s{2,}/g, " ").trim();
    const times = matches.map((m) =>
      Math.max(0, Number(m[1]) * 60 + Number(m[2]) + Number(`0.${(m[3] || "0").padEnd(3, "0")}`) - shift)
    );
    if (!text) silent.push(...times);
    else if (!times.length) out.push({ time: null, text });
    else for (const time of times) out.push({ time, text });
  }

  const sung = out.flatMap((l) => (l.time === null ? [] : [l.time])).sort((a, b) => a - b);
  if (sung.length) {
    // The opening, before the first word.
    if (sung[0] >= BREAK) out.push({ time: 0, text: "", until: sung[0] });
    for (const time of new Set(silent)) {
      const back = sung.find((t) => t > time);
      if (time > sung[0] && back !== undefined && back - time >= BREAK) out.push({ time, text: "", until: back });
    }
  }

  return out.sort((a, b) => {
    if (a.time === null) return b.time === null ? 0 : 1;
    return b.time === null ? -1 : a.time - b.time;
  });
}

/** The line being sung, or -1: before the singing, or when there is no timing. */
export function lyricIndexAt(lines: LyricLine[], progress: number, offset = 0): number {
  if (progress <= 0.25) return -1;
  // Slightly ahead, so a line lights up as the singer starts it.
  const now = progress + 0.15 + offset;
  let index = -1;
  for (let i = 0; i < lines.length; i++) {
    const time = lines[i].time;
    if (time === null) continue;
    if (time > now) break;
    index = i;
  }
  return index;
}

/** The offset that makes "line" the one being sung when it was tapped. */
export function offsetFor(lineTime: number, progress: number): number {
  // People tap a moment after the line starts.
  const offset = Math.round((lineTime - (progress - 0.3) - 0.15) * 10) / 10;
  // Zero is how "never adjusted" is stored, so keep a trace of the choice.
  return offset || 0.1;
}

interface Version {
  id: string;
  label: string;
  /** The timing belongs to a recording of this length. */
  exact: boolean;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export interface Lyrics {
  lines: LyricLine[];
  /** The words carry times, though they may be for another edit of the song. */
  timed: boolean;
  /** Safe to highlight: the timing fits, or the listener has synced it. */
  trusted: boolean;
  label: string;
  version: number;
  versions: number;
  /** The version shown, so that an adjustment can be tied to it. */
  versionId: string;
  /** The listener's adjustment, in seconds, for the version shown. */
  offset: number;
  nextVersion: () => void;
}

/**
 * Fetches a downloaded song's words once, so this device keeps them for when
 * there is no signal. The same questions the player asks when it plays.
 */
export async function keepLyrics(track: Track): Promise<void> {
  const query = new URLSearchParams({
    title: track.title,
    artist: track.artist,
    duration: String(Math.round(track.duration || 0)),
  });
  try {
    const res = await fetch(`/api/lyrics?${query}`);
    const data = res.ok ? await res.json() : null;
    if (!data?.exact) await fetch(`/api/lyrics/captions?id=${encodeURIComponent(track.id)}`);
  } catch {
    // They are saved the next time the song plays with a signal.
  }
}

/** The lyrics of a song: empty while loading or when there are none. */
export function useLyrics(track: Track | null): Lyrics {
  // With lyrics switched off there are none anywhere, and none are fetched.
  const on = usePlayerStore((s) => s.showLyrics);
  const id = on ? (track?.id ?? "") : "";
  const title = track?.title ?? "";
  const artist = track?.artist ?? "";
  const source = track?.source;
  const known = Math.round(track?.duration || 0);
  // Some files only say how long they are once they play.
  const playing = usePlayerStore((s) => (s.tracks[s.currentIndex]?.id === id ? Math.round(s.duration || 0) : 0));
  const duration = known || playing;
  // A video known to be longer than its song, still playing as the video: the
  // song's timing would run ahead of the singer.
  const swapped = Boolean(track && songAudioOf(track));
  const runsAhead = useSongAudio((s) => {
    const found = s.known[id];
    return !swapped && Boolean(found?.longer || found?.audio);
  });
  const chosen = usePlayerStore((s) => s.lyricVersions[id]);
  const stored = usePlayerStore((s) => s.lyricOffsets[id]);
  const [loaded, setLoaded] = useState<{ id: string; versions: Version[] }>({ id: "", versions: [] });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const show = (versions: Version[]) => {
      if (!cancelled) setLoaded({ id, versions });
    };
    const get = async (url: string) => {
      const res = await fetch(url);
      return res.ok ? res.json() : null;
    };
    const load = async () => {
      // Spoken words and live radio have no song lyrics to look for.
      if (source === "podcast" || source === "radio") return show([]);
      const query = new URLSearchParams({ title, artist, duration: String(duration) });
      const data = await get(`/api/lyrics?${query}`).catch(() => null);
      let versions: Version[] = data?.versions ?? [];
      if (runsAhead) versions = versions.map((v) => ({ ...v, exact: false }));
      show(versions);
      // No fitting timing: captions written for this very video are timed to it.
      if (source !== "youtube" || swapped || (data?.exact && !runsAhead)) return;
      const captions = await get(`/api/lyrics/captions?id=${encodeURIComponent(id)}`).catch(() => null);
      if (captions?.syncedLyrics) {
        show([
          { id: "captions", label: tr("Captions from this video"), exact: true, syncedLyrics: captions.syncedLyrics, plainLyrics: null },
          ...versions,
        ]);
      }
    };
    // The length is part of the question: give the player a moment to learn it,
    // so that a song is usually asked about once. One whose length takes longer
    // is shown without it, then asked about again with it for a better match.
    const wait = duration ? null : window.setTimeout(() => void load(), 2500);
    if (wait === null) void load();
    return () => {
      cancelled = true;
      if (wait !== null) window.clearTimeout(wait);
    };
  }, [id, title, artist, source, duration, swapped, runsAhead]);

  const versions = loaded.id === id ? loaded.versions : [];
  const index = Math.max(0, versions.findIndex((v) => v.id === chosen));
  const current = versions[index];
  const raw = current ? current.syncedLyrics || current.plainLyrics || "" : "";
  const lines = useMemo(() => (raw ? parseLyrics(raw) : NONE), [raw]);
  const timed = lines.some((l) => l.time !== null);
  // An adjustment made for one version means nothing for another shown in its place.
  const fits = !chosen || current?.id === chosen;
  const synced = fits && stored !== undefined;

  return {
    lines,
    timed,
    trusted: timed && (Boolean(current?.exact) || synced),
    label: current?.label ?? "",
    version: index,
    versions: versions.length,
    versionId: current?.id ?? "",
    offset: fits ? (stored ?? 0) : 0,
    nextVersion: () => {
      const next = versions[(index + 1) % versions.length];
      if (next) usePlayerStore.getState().setLyricVersion(id, next.id);
    },
  };
}

/** Re-renders only when the highlighted line changes, not on every tick. */
export function useActiveLyric(lyrics: Lyrics, trackId: string): number {
  return usePlayerStore((s) =>
    lyrics.trusted && s.tracks[s.currentIndex]?.id === trackId ? lyricIndexAt(lyrics.lines, s.progress, lyrics.offset) : -1
  );
}
