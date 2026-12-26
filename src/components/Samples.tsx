// A full-screen feed to swipe through: thirty seconds of a new song at a time.
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Heart, Loader2, Play, ListPlus, Pause, ThumbsDown, X } from "lucide-react";
import { songAddress, usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { knownTracks } from "../store/library";
import { artistName } from "../store/blocking";
import { fetchRadio } from "../radio";
import { fetchWithin } from "../utils/apiFetch";
import { clipStart } from "../quiz";
import { newToYou, sampleQueries, SAMPLE_SECONDS } from "../samples";
import { useQuietPlayer } from "../useQuietPlayer";
import { onMobileData } from "../dataSaver";
import { shuffled } from "../utils/list";
import { pushToast, pushUndo } from "../utils/toast";
import { audioEngine } from "../audio/audioEngine";
import { tr } from "../i18n";

export function Samples() {
  const open = useUiStore((s) => s.samplesOpen);
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  // Samples are new songs, so there are none to show without fetching.
  useEffect(() => {
    if (!open || !offlineOnly) return;
    pushToast(tr("Samples use data. Turn off Offline Only to see them."), "warn");
    useUiStore.getState().setSamplesOpen(false);
  }, [open, offlineOnly]);
  return open && !offlineOnly ? <Feed /> : null;
}

/** Stops a clip and the download behind it. */
function release(el: HTMLAudioElement | null) {
  if (!el) return;
  el.removeAttribute("src");
  el.load();
}

/** Only the cards within reach are drawn; the rest hold their place. */
const DRAWN = 3;

async function searched(endpoint: string): Promise<Track[]> {
  const res = await fetchWithin(60_000, endpoint);
  const data = await res.json();
  return res.ok && Array.isArray(data?.results) ? data.results : [];
}

async function moreSongs(shown: Track[], round: number) {
  const state = usePlayerStore.getState();
  const { radio, search } = sampleQueries(state, round);
  const found = await Promise.allSettled([...radio.map(fetchRadio), searched(search)]);
  const songs = found.flatMap((r) => (r.status === "fulfilled" ? r.value : []));
  return shuffled(newToYou(songs, knownTracks(state).values(), state, shown));
}

type Clip = "loading" | "playing" | "paused" | "failed";

function Feed() {
  const [songs, setSongs] = useState<Track[]>([]);
  const [asking, setAsking] = useState(true);
  const [active, setActive] = useState(0);
  const [clip, setClip] = useState<Clip>("loading");
  const feed = useRef<HTMLDivElement | null>(null);
  const bar = useRef<HTMLSpanElement | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  /** The next clip, fetched while this one plays. */
  const ahead = useRef<HTMLAudioElement | null>(null);
  const busy = useRef(false);
  const round = useRef(0);
  const letGo = useQuietPlayer(audio);
  const favorites = usePlayerStore((s) => s.favorites);
  const close = () => useUiStore.getState().setSamplesOpen(false);

  const load = useCallback(async (shown: Track[]) => {
    if (busy.current) return;
    busy.current = true;
    setAsking(true);
    let more: Track[] = [];
    for (let tries = 0; tries < 3 && !more.length; tries++) more = await moreSongs(shown, round.current++);
    // Only a real addition changes the list: an empty answer must not ask again.
    if (more.length) setSongs((now) => [...now, ...more.filter((t) => !now.some((n) => n.id === t.id))]);
    setAsking(false);
    busy.current = false;
  }, []);

  useEffect(() => {
    void load([]);
  }, [load]);

  useEffect(() => feed.current?.focus(), []);

  // More arrive before the end is reached.
  useEffect(() => {
    if (songs.length && active >= songs.length - 3) void load(songs);
  }, [active, songs, load]);

  // The card filling the screen is the one that plays.
  useEffect(() => {
    const root = feed.current;
    if (!root) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        }
      },
      { root, threshold: 0.6 }
    );
    root.querySelectorAll("[data-index]").forEach((card) => watcher.observe(card));
    return () => watcher.disconnect();
  }, [songs.length]);

  const url = songs[active] && songAddress(songs[active].audioUrl);
  const nextUrl = songs[active + 1] && songAddress(songs[active + 1].audioUrl);

  useEffect(() => {
    if (!url) return;
    // One that failed while waiting has had its error event already: a new one is asked for.
    const ready = ahead.current?.dataset.url === url && !ahead.current.error ? ahead.current : null;
    const el = ready ?? new Audio(url);
    // Swiped somewhere else: what was fetched ahead is not wanted now.
    if (!ready) release(ahead.current);
    ahead.current = null;
    audio.current = el;
    el.volume = usePlayerStore.getState().volume;
    setClip("loading");
    let start = 0;
    const current = () => audio.current === el;
    const begin = () => {
      start = clipStart(el.duration, Math.random(), SAMPLE_SECONDS);
      el.currentTime = start;
      // A phone may want a tap first.
      el.play().then(
        () => current() && setClip("playing"),
        () => current() && setClip("paused")
      );
    };
    el.ontimeupdate = () => {
      const heard = el.currentTime - start;
      if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, Math.max(0, heard / SAMPLE_SECONDS))})`;
      if (heard >= SAMPLE_SECONDS) el.currentTime = start; // round again
    };
    el.onended = () => {
      el.currentTime = start;
      void el.play().catch(() => {});
    };
    el.onerror = () => current() && setClip("failed");
    if (el.readyState >= 1) begin();
    else el.onloadedmetadata = begin;
    return () => {
      el.onloadedmetadata = el.ontimeupdate = el.onended = el.onerror = null;
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [url]);

  useEffect(() => {
    // Once for each song, however often this one is paused. Not on mobile data.
    if (!nextUrl || clip !== "playing" || ahead.current?.dataset.url === nextUrl || onMobileData()) return;
    release(ahead.current);
    const el = new Audio();
    el.preload = "auto";
    el.dataset.url = nextUrl;
    el.src = nextUrl;
    ahead.current = el;
  }, [nextUrl, clip]);

  // Closing the feed stops that download too.
  useEffect(() => () => release(ahead.current), []);

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    if (el.paused) el.play().then(() => setClip("playing"), () => setClip("paused"));
    else {
      el.pause();
      setClip("paused");
    }
  }, []);

  const go = useCallback((step: number) => {
    const root = feed.current;
    if (root) root.scrollBy({ top: step * root.clientHeight, behavior: "smooth" });
  }, []);

  const song = songs[active];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A window on top (such as "add to playlist") has the keys.
      if (document.querySelector('[aria-modal="true"]:not(.samples)') || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "escape") useUiStore.getState().setSamplesOpen(false);
      else if (key === "arrowdown" || key === "pagedown") go(1);
      else if (key === "arrowup" || key === "pageup") go(-1);
      else if (key === " " && (e.target as HTMLElement).tagName !== "BUTTON") toggle();
      else if (key === "l" && song && !e.repeat) usePlayerStore.getState().toggleFavorite(song);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, toggle, song]);

  function playWhole(track: Track) {
    letGo.current();
    close();
    void audioEngine.unlock();
    usePlayerStore.getState().playTrackNow(track);
  }

  function notForMe(track: Track) {
    usePlayerStore.getState().blockSong(track, 30);
    pushUndo(tr("Snoozed \"{title}\" for 30 days", { title: track.title }), () => usePlayerStore.getState().unblockSong(track.id));
    go(1);
  }

  return (
    <div className="samples" role="dialog" aria-modal="true" aria-label={tr("Samples")}>
      <header>
        <h2>{tr("Samples")}</h2>
        <span>{tr("New songs, {n} seconds each", { n: SAMPLE_SECONDS })}</span>
        <button className="btn-glass sheet-close" aria-label={tr("Close Samples")} onClick={close}>
          <X size={16} />
        </button>
      </header>
      {/* The feed holds the focus, so Space and the arrows work at once. */}
      <div className="samples-feed" ref={feed} tabIndex={-1}>
        {songs.map((track, index) => {
          const liked = favorites.includes(track.id);
          const here = index === active;
          if (Math.abs(index - active) > DRAWN) {
            return <section key={track.id} className="sample" data-index={index} aria-label={track.title} inert />;
          }
          return (
            <section key={track.id} className="sample" data-index={index} aria-label={track.title} inert={!here}>
              <img className="sample-back" src={track.coverUrl} alt="" loading="lazy" />
              <button className="sample-art" onClick={toggle} aria-label={clip === "playing" ? tr("Pause the clip") : tr("Play the clip")}>
                <img src={track.coverUrl} alt="" loading="lazy" />
                {here && clip !== "playing" && (
                  <span>
                    {clip === "loading" ? <Loader2 size={34} className="spin" /> : <Pause size={34} />}
                  </span>
                )}
              </button>
              <h3 className="ellipsis">{track.title}</h3>
              <p className="ellipsis">{artistName(track.artist)}</p>
              <div className="sample-progress" aria-hidden="true">
                <span ref={here ? bar : undefined} />
              </div>
              {here && clip === "failed" && <p role="status">{tr("That one would not load. Swipe on.")}</p>}
              <div className="sample-actions">
                <button className={`btn-glass pill ${liked ? "btn-glass-active" : ""}`} aria-pressed={liked} onClick={() => usePlayerStore.getState().toggleFavorite(track)}>
                  <Heart size={15} fill={liked ? "#ff4d8d" : "none"} /> {tr("Like")}
                </button>
                <button className="btn-glass pill" onClick={() => useUiStore.getState().pickPlaylist(track)}>
                  <ListPlus size={15} /> {tr("Add")}
                </button>
                <button className="pill pill-primary" onClick={() => playWhole(track)}>
                  <Play size={15} fill="#0a0a0f" /> {tr("Play song")}
                </button>
                <button className="btn-glass pill" onClick={() => notForMe(track)}>
                  <ThumbsDown size={15} /> {tr("Not for me")}
                </button>
              </div>
            </section>
          );
        })}
        {!songs.length && (
          <div className="sample sample-empty" role="status">
            {asking ? (
              <>
                <Loader2 size={30} className="spin" /> {tr("Finding songs for you...")}
              </>
            ) : (
              <>
                {tr("Nothing came back. Check your connection.")}
                <button className="btn-glass pill" onClick={() => void load([])}>
                  {tr("Try again")}
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {songs.length > 0 && (
        <div className="samples-arrows">
          <button className="btn-glass" aria-label={tr("Previous sample")} disabled={active === 0} onClick={() => go(-1)}>
            <ChevronUp size={18} />
          </button>
          <button className="btn-glass" aria-label={tr("Next sample")} disabled={active >= songs.length - 1} onClick={() => go(1)}>
            <ChevronDown size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
