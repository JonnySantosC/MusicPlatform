// A music video can talk before and between the music, so lyrics timed to the
// song run ahead of the singer. Such a video plays the song's own audio upload
// instead: the same song, no talking, and words that fit. The queue's copy
// keeps its id, so likes and playlists do not change. When the app cannot tell,
// or picks wrong, the listener chooses the upload.
import { create } from "zustand";
import { usePlayerStore, type Track } from "./store/player";
import { useUiStore } from "./store/ui";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

/** What was learnt about one video. */
export interface Known {
  /** The video's length in seconds. */
  video: number;
  /** The upload that is just the song, and that song's length. */
  audio?: string;
  length?: number;
  /** The video runs longer than its song: the song's timing would run ahead. */
  longer?: boolean;
  /** The listener picked the upload, or asked for the video. */
  chosen?: boolean;
  off?: boolean;
  /** When it was looked up. */
  at: number;
}

const KEPT = "monkey-song-audio-2";
const MOST = 500;
/**
 * A video this much longer than its song has talking or a film around it. An
 * upload that does not call itself a video has to be longer still.
 */
const EXTRA = 8;
const EXTRA_UNMARKED = 20;
/** Seconds an upload of the song may differ from the lyrics' length. */
const NEAR = 6;
/** Nothing found is asked again after a day. */
const AGAIN = 24 * 60 * 60 * 1000;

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

const squeezed = (s: string) => s.replace(/ /g, "");
const editsOf = (s: string) => EDITS.filter((word) => has(plain(s), word)).join();
const isTopic = (artist: string) => /-\s*topic$/i.test(artist);

/** Whether a search result is this song, by its title and artist. */
function sameSong(found: Track, song: { artist: string; title: string }) {
  const title = plain(song.title);
  const artist = plain(song.artist);
  if (!title || !artist) return false;
  const name = plain(songParts(found).title);
  if (name !== title && !has(plain(found.title), title)) return false;
  const by = plain(channel(found.artist));
  return has(plain(found.title), artist) || squeezed(by).includes(squeezed(artist)) || has(artist, by);
}

/**
 * The upload that is just this song, among search results, and the length its
 * lyrics go by. `lengths` are the song's, from its lyrics, the likeliest first;
 * without one only the label's own "Topic" upload will do.
 */
export function pickAudio(results: Track[], track: Track, lengths: number[]): { track: Track; length: number } | null {
  const song = songParts(track);
  const video = track.duration || 0;
  let best: { track: Track; length: number; score: number } | null = null;
  for (const found of results) {
    const long = found.duration || 0;
    if (found.id === track.id || long < 30 || long > video - 5) continue;
    if (VIDEO.test(found.title) || /vevo$/i.test(found.artist) || !sameSong(found, song)) continue;
    if (editsOf(found.title) !== editsOf(track.title)) continue;
    const exactName = plain(songParts(found).title) === plain(song.title);
    const topic = isTopic(found.artist);
    const index = lengths.findIndex((length) => Math.abs(long - length) <= NEAR);
    if (lengths.length ? index < 0 : !topic || !exactName || video - long < EXTRA) continue;
    const length = index < 0 ? Math.round(long) : lengths[index];
    const score = (topic ? 8 : 0) + (/\baudio\b/i.test(found.title) ? 4 : 0) + (exactName ? 2 : 0) - Math.abs(long - length) / 2 - Math.max(0, index) * 4;
    if (!best || score > best.score) best = { track: found, length, score };
  }
  return best && { track: best.track, length: best.length };
}

function saved(): Record<string, Known> {
  try {
    const data = JSON.parse(window.localStorage.getItem(KEPT) ?? "{}");
    const ok = (k: Known) => k?.video > 0 && (k.audio === undefined || /^[\w-]{11}$/.test(k.audio));
    return Object.fromEntries(Object.entries((data ?? {}) as Record<string, Known>).filter(([, v]) => ok(v)));
  } catch {
    return {};
  }
}

export const useSongAudio = create<{ known: Record<string, Known> }>(() => ({
  known: typeof window === "undefined" ? {} : saved(),
}));

function remember(id: string, found: Omit<Known, "at">) {
  const others = Object.entries(useSongAudio.getState().known).filter(([other]) => other !== id);
  const known = Object.fromEntries([...others, [id, { ...found, at: Date.now() }] as const].slice(-MOST));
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

/** A song from YouTube that could be a video of it. */
export const mayBeVideo = (track: Track) =>
  (!track.source || track.source === "youtube") && /^[\w-]{11}$/.test(track.id) && !isTopic(track.artist);

const get = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
};

/** The song's likely lengths, from its lyrics, the one most people have first. */
async function songLengths(track: Track): Promise<number[]> {
  // Asked without a length, the answer leads with the one most people have.
  const lyrics = await get(`/api/lyrics?${new URLSearchParams({ title: track.title, artist: track.artist, duration: "0" })}`);
  const exact = (lyrics?.versions ?? []).filter((v: { exact?: boolean; duration?: number }) => v.exact && (v.duration ?? 0) > 30);
  return [...new Set<number>(exact.map((v: { duration: number }) => v.duration))];
}

const search = async (q: string): Promise<Track[]> => (await get(`/api/search?${new URLSearchParams({ q })}`)).results ?? [];

/** Ways of asking for the song alone. */
const asks = (track: Track) => {
  const song = songParts(track);
  const name = `${song.artist} ${song.title}`;
  return [`${name} audio`, name, `${name} lyrics`];
};

const looking = new Set<string>();
/** When a video could not be looked up. */
const failed = new Map<string, number>();

async function lookUp(track: Track) {
  const video = Math.round(track.duration || 0);
  if (looking.has(track.id) || Date.now() - (failed.get(track.id) ?? -3e5) < 3e5) return;
  looking.add(track.id);
  try {
    const marked = isMusicVideo(track);
    const lengths = await songLengths(track);
    const extra = marked ? EXTRA : EXTRA_UNMARKED;
    const long = lengths.length > 0 && video - lengths[0] >= extra;
    // Just the song; or nothing says what the song's length is.
    if (!long && (lengths.length > 0 || !marked)) return remember(track.id, { video });
    const results: Track[] = [];
    let pick: ReturnType<typeof pickAudio> = null;
    for (const q of asks(track)) {
      results.push(...(await search(q)));
      pick = pickAudio(results, track, lengths);
      if (pick) break;
    }
    remember(track.id, pick ? { video, audio: pick.track.id, length: pick.length, longer: true } : { video, longer: long });
  } catch {
    failed.set(track.id, Date.now());
  } finally {
    looking.delete(track.id);
  }
}

/** A video's own length, though its queue entry may carry the song's. */
const videoLength = (track: Track) => useSongAudio.getState().known[track.id]?.video ?? Math.round(track.duration || 0);

/** An upload the listener may choose, and whether the lyrics would fit it. */
export interface Choice {
  track: Track;
  fits: boolean;
}

/** Uploads of this song to choose among, the likeliest first. */
export async function songChoices(track: Track): Promise<Choice[]> {
  const original = { ...track, duration: videoLength(track) };
  const lengths = await songLengths(original).catch(() => []);
  const [audio, name] = asks(original);
  const found = [...(await search(audio)), ...(await search(name).catch(() => []))];
  const unique = [...new Map(found.filter((t) => t.id !== track.id && (t.duration || 0) >= 30).map((t) => [t.id, t])).values()];
  const same = unique.filter((t) => sameSong(t, songParts(original)));
  const fits = (t: Track) => lengths.some((length) => Math.abs((t.duration || 0) - length) <= NEAR);
  const rank = (t: Track) => (fits(t) ? 4 : 0) + (isTopic(t.artist) ? 2 : 0) - (VIDEO.test(t.title) ? 3 : 0);
  return (same.length ? same : unique)
    .map((t) => ({ track: t, fits: fits(t) }))
    .sort((a, b) => rank(b.track) - rank(a.track))
    .slice(0, 10);
}

/** The listener's choice for a video: an upload, or null for the video itself. */
export async function chooseSong(track: Track, pick: Track | null) {
  const video = videoLength(track);
  if (!pick) {
    remember(track.id, { ...useSongAudio.getState().known[track.id], video, off: true, chosen: false });
    return;
  }
  const lengths = await songLengths({ ...track, duration: video }).catch(() => []);
  const long = Math.round(pick.duration || 0);
  const length = lengths.find((value) => Math.abs(long - value) <= NEAR) ?? long;
  remember(track.id, { video, audio: pick.id, length, longer: true, chosen: true });
}

/** How a download is saved and removed, handed in by the app. */
export interface Downloads {
  save: (track: Track) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}
let downloads: Downloads | null = null;
/** Downloads being changed over from video to song. */
const changing = new Set<string>();

function apply(next: Track) {
  usePlayerStore.setState((s) => {
    const lyricOffsets = { ...s.lyricOffsets };
    // A nudge made for the other recording would be wrong for this one.
    delete lyricOffsets[next.id];
    return {
      tracks: s.tracks.map((t) => (t.id === next.id ? next : t)),
      lyricOffsets,
      ...(s.tracks[s.currentIndex]?.id === next.id && { progress: 0 }),
    };
  });
}

/** Looks at the song playing and the one after it, and swaps or swaps back. */
function check() {
  const state = usePlayerStore.getState();
  const videoOn = useUiStore.getState().videoOn;
  const known = useSongAudio.getState().known;
  for (const index of [state.currentIndex, state.currentIndex + 1]) {
    const track = state.tracks[index];
    if (!track || !mayBeVideo(track)) continue;
    const playing = index === state.currentIndex;
    const found = known[track.id];
    const swapped = songAudioOf(track);
    const wanted = !videoOn && !found?.off && Boolean(found?.chosen || state.songForVideos);
    const saved = state.offlineTracks[track.id];

    if (!found || (!found.audio && !found.chosen && !found.off && Date.now() - found.at > AGAIN)) {
      if (!swapped && track.duration && track.duration >= 60 && track.duration <= 900 && !state.offlineOnly) void lookUp(track);
      if (!found) continue;
    }
    if (!wanted) {
      if (!swapped) continue;
      // A downloaded song stays unless the video was asked for: then it goes.
      if (saved && !found.off) continue;
      if (saved) void downloads?.remove(track.id);
      apply(withOwnAudio(track, found.video));
      return;
    }
    if (!found.audio || !found.length || swapped === found.audio || state.offlineOnly) continue;
    // Well into the song, it is left to finish: next time it is right.
    if (playing && !found.chosen && state.progress > Math.max(60, found.video - found.length + 30)) continue;
    const next = withSongAudio(track, found.audio, found.length);
    if (saved && songAudioOf(saved) !== found.audio) {
      // The downloaded file is the video: the song is saved over it first.
      if (!downloads || changing.has(track.id)) continue;
      changing.add(track.id);
      void downloads.save(next).then((ok) => {
        // Left marked when it fails, so it is not tried over and over.
        if (!ok) return;
        changing.delete(track.id);
        check();
      });
      continue;
    }
    apply(next);
    if (playing) pushToast(tr("Playing the song without the video's talking."), "info");
    // The store has changed: it is looked at again from the start.
    return;
  }
}

export function startSongAudio(use: Downloads) {
  downloads = use;
  const stops = [
    usePlayerStore.subscribe((s, before) => {
      if (s.tracks !== before.tracks || s.currentIndex !== before.currentIndex || s.songForVideos !== before.songForVideos) check();
    }),
    useUiStore.subscribe((s, before) => s.videoOn !== before.videoOn && check()),
    useSongAudio.subscribe(check),
  ];
  check();
  return () => stops.forEach((stop) => stop());
}
