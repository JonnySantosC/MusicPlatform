// A music video can talk before and between the music, so lyrics timed to the
// song run ahead of the singer. With "Skip talking" on, such a video plays the
// song's own audio upload instead: the same song, no talking, and words that fit.
// The queue's copy keeps its id, so likes and playlists do not change.
import { create } from "zustand";
import { usePlayerStore, type Track } from "./store/player";
import { useUiStore } from "./store/ui";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

/** What was learnt about one video. `false`: it is just the song. */
export type Known = false | {
  /** The song's own audio upload, when one was found. */
  audio?: string;
  /** Lengths in seconds. */
  length: number;
  video: number;
};

const KEPT = "monkey-song-audio";
const MOST = 500;
/** A video this much longer than its song has talking or a film around it. */
const EXTRA = 8;

const VIDEO = /official\s*(music\s*)?video|music\s*video|video\s*(oficial|officiel|clip|musical)|clip\s*(oficial|officiel)|videoclip|official\s*mv|\bm\/v\b|\bmv\b|[([]\s*(official|oficial|video)\s*[)\]]/i;
/** Words in brackets that describe the upload, not the song. */
const NOISE = /official|oficial|video|audio|lyrics?|letra|visuali[sz]er|remaster|\b4k\b|\bhd\b|\bmv\b|m\/v|explicit|clip/i;
/** Words that mean another recording. */
const EDITS = ["remix", "live", "en vivo", "acoustic", "instrumental", "karaoke", "cover", "sped up", "slowed", "reverb", "nightcore", "8d", "demo", "extended", "loop", "hour"];

export const isMusicVideo = (track: { title: string; artist: string }) =>
  VIDEO.test(track.title) || /vevo$/i.test(track.artist);

const plain = (s: string) =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const has = (text: string, words: string) => ` ${text} `.includes(` ${words} `);
const channel = (name: string) => name.replace(/\s*-\s*topic$/i, "").replace(/vevo$/i, "").replace(/\s*\bofficial\b\s*/i, " ").trim();

/** "Artist - Song (Official Video)" as the artist and the song. */
export function songParts(track: { title: string; artist: string }) {
  const title = track.title
    .replace(/[([{【][^)\]}】]*[)\]}】]/g, (group) => (NOISE.test(group) || /\b(feat|ft)\b\.?/i.test(group) ? " " : group))
    .replace(/\s\|.*$/, "")
    .replace(/\s(feat|ft)\.?\s[^-–—([{]*/i, " ")
    .replace(/\s[-–—]\s(official|remaster)[^-–—]*$/i, "")
    .replace(/["“”]/g, "")
    .replace(/\s+(official\s*(music\s*)?video|music video|official mv)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  const split = /^(.+?)\s[-–—]\s(.+)$/.exec(title);
  return split ? { artist: split[1].trim(), title: split[2].trim() } : { artist: channel(track.artist), title };
}

/**
 * The upload that is just this song, among search results. `length` is the
 * song's, when lyrics gave one; without it only the label's own "Topic" upload
 * will do.
 */
export function pickAudio(results: Track[], track: Track, length: number | null): Track | null {
  const song = songParts(track);
  const title = plain(song.title);
  const artist = plain(song.artist);
  if (!title || !artist) return null;
  const video = track.duration || 0;
  const edits = (s: string) => EDITS.filter((word) => has(plain(s), word)).join();
  let best: { track: Track; score: number } | null = null;
  for (const found of results) {
    const long = found.duration || 0;
    if (found.id === track.id || long < 30 || VIDEO.test(found.title) || /vevo$/i.test(found.artist)) continue;
    const name = plain(songParts(found).title);
    if (name !== title && !has(plain(found.title), title)) continue;
    const by = plain(channel(found.artist));
    const squeezed = (s: string) => s.replace(/ /g, "");
    if (!has(plain(found.title), artist) && !squeezed(by).includes(squeezed(artist)) && !has(artist, by)) continue;
    if (edits(found.title) !== edits(track.title)) continue;
    const topic = /-\s*topic$/i.test(found.artist);
    if (length === null ? !topic || name !== title || video - long < EXTRA : Math.abs(long - length) > 3) continue;
    const score = (topic ? 8 : 0) + (/\baudio\b/i.test(found.title) ? 4 : 0) + (name === title ? 2 : 0) - (length === null ? 0 : Math.abs(long - length) / 10);
    if (!best || score > best.score) best = { track: found, score };
  }
  return best?.track ?? null;
}

function saved(): Record<string, Known> {
  try {
    const data = JSON.parse(window.localStorage.getItem(KEPT) ?? "{}");
    const ok = (v: unknown) => {
      const k = v as Exclude<Known, false>;
      return v === false || (k?.length > 0 && k.video > 0 && (k.audio === undefined || /^[\w-]{11}$/.test(k.audio)));
    };
    return Object.fromEntries(Object.entries((data ?? {}) as Record<string, Known>).filter(([, v]) => ok(v)));
  } catch {
    return {};
  }
}

export const useSongAudio = create<{ known: Record<string, Known> }>(() => ({
  known: typeof window === "undefined" ? {} : saved(),
}));

function remember(id: string, found: Known) {
  const known = Object.fromEntries([...Object.entries(useSongAudio.getState().known), [id, found] as const].slice(-MOST));
  useSongAudio.setState({ known });
  try {
    window.localStorage.setItem(KEPT, JSON.stringify(known));
  } catch {
    // Full: it is looked up again next time.
  }
}

/** The upload a queue entry is playing in place of its video, if any. */
export const songAudioOf = (track: { audioUrl: string }) => /^\/api\/stream\/([\w-]{11})\?as=/.exec(track.audioUrl)?.[1];

export const withSongAudio = (track: Track, audio: string, length: number): Track => ({
  ...track,
  audioUrl: `/api/stream/${audio}?as=${track.id}`,
  duration: length,
});

const withOwnAudio = (track: Track, video: number | undefined): Track => ({
  ...track,
  audioUrl: `/api/stream/${track.id}`,
  duration: video,
});

const looking = new Set<string>();
/** When a video could not be looked up. */
const failed = new Map<string, number>();

async function lookUp(track: Track) {
  const video = Math.round(track.duration || 0);
  if (looking.has(track.id) || Date.now() - (failed.get(track.id) ?? -3e5) < 3e5) return;
  looking.add(track.id);
  try {
    const get = async (url: string) => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    };
    // Asked without a length, the answer leads with the one most people have.
    const lyrics = await get(`/api/lyrics?${new URLSearchParams({ title: track.title, artist: track.artist, duration: "0" })}`).catch(() => null);
    const usual = (lyrics?.versions ?? []).find((v: { exact?: boolean; duration?: number }) => v.exact && (v.duration ?? 0) > 30);
    const length: number | null = usual?.duration ?? null;
    if (length !== null && video - length < EXTRA) return remember(track.id, false);
    const song = songParts(track);
    const data = await get(`/api/search?${new URLSearchParams({ q: `${song.artist} ${song.title} audio` })}`);
    const pick = pickAudio(data.results ?? [], track, length);
    if (pick) remember(track.id, { audio: pick.id, length: Math.round(pick.duration!), video });
    else remember(track.id, length === null ? false : { length, video });
  } catch {
    failed.set(track.id, Date.now());
  } finally {
    looking.delete(track.id);
  }
}

/** Looks at the song playing and the one after it, and swaps or swaps back. */
function check() {
  const state = usePlayerStore.getState();
  const wanted = state.skipTalking && !useUiStore.getState().videoOn;
  const known = useSongAudio.getState().known;
  for (const index of [state.currentIndex, state.currentIndex + 1]) {
    const track = state.tracks[index];
    if (!track || track.source !== "youtube" || !/^[\w-]{11}$/.test(track.id)) continue;
    const playing = index === state.currentIndex;
    const found = known[track.id];
    let next: Track | null = null;
    if (songAudioOf(track)) {
      // A downloaded one stays: the file saved is the song's audio.
      if (!wanted && !state.offlineTracks[track.id]) next = withOwnAudio(track, found ? found.video : undefined);
    } else {
      // A downloaded song plays the file that was downloaded.
      if (state.offlineTracks[track.id] || !track.duration || !isMusicVideo(track)) continue;
      if (found === undefined) {
        if (!state.offlineOnly) void lookUp(track);
      } else if (wanted && found && found.audio && !state.offlineOnly) {
        // Well into the song, it is left to finish: next time it is right.
        if (playing && state.progress > 45) continue;
        next = withSongAudio(track, found.audio, found.length);
      }
    }
    if (!next) continue;
    const swapped = next;
    usePlayerStore.setState((s) => {
      const lyricOffsets = { ...s.lyricOffsets };
      // A nudge made for the other recording would be wrong for this one.
      delete lyricOffsets[swapped.id];
      return {
        tracks: s.tracks.map((t) => (t.id === swapped.id ? swapped : t)),
        lyricOffsets,
        ...(s.tracks[s.currentIndex]?.id === swapped.id && { progress: 0 }),
      };
    });
    if (playing && songAudioOf(swapped)) pushToast(tr("Playing the song without the video's talking."), "info");
    // The store has changed: it is looked at again from the start.
    return;
  }
}

export function startSongAudio() {
  const stops = [
    usePlayerStore.subscribe((s, before) => {
      if (s.tracks !== before.tracks || s.currentIndex !== before.currentIndex || s.skipTalking !== before.skipTalking) check();
    }),
    useUiStore.subscribe((s, before) => s.videoOn !== before.videoOn && check()),
    useSongAudio.subscribe(check),
  ];
  check();
  return () => stops.forEach((stop) => stop());
}
