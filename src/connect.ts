// Monkey Connect. On the computer: report what plays and carry out orders. On a
// phone using the computer's link: watch it, press its buttons, and move the
// song from one to the other.
import { usePlayerStore, type Track } from "./store/player";
import { toTrack } from "./store/sanitize";
import { useUiStore, type RemotePlayer } from "./store/ui";
import { audioEngine } from "./audio/audioEngine";
import { rateOf } from "./speed";
import { isAndroidApp } from "./android";
import { pushToast } from "./utils/toast";
import { fetchWithin } from "./utils/apiFetch";
import { tr } from "./i18n";

export type Order =
  | { type: "play" | "pause" | "next" | "prev" }
  | { type: "seek" | "volume"; value: number }
  | { type: "song"; song: Track; at: number }
  | { type: "queue"; song: Track }
  | { type: "jump"; id: string };

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

const wait = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

// A computer that has gone quiet must not leave a button waiting for minutes.
const ANSWER_WITHIN = 10_000;

const post = (action: string, body: unknown) =>
  fetchWithin(ANSWER_WITHIN, `/api/connect/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

/** A browser stays silent until the page has been clicked or tapped once. */
const mayStart = () => navigator.userActivation?.hasBeenActive ?? true;

// ---------------------------------------------------------------- the computer

export function carryOut(order: Order) {
  const state = usePlayerStore.getState();
  switch (order.type) {
    case "play":
    case "pause":
      if (order.type === "play") void audioEngine.unlock();
      return state.setIsPlaying(order.type === "play");
    case "next":
      return state.nextTrack();
    case "prev":
      return state.prevTrack();
    case "seek":
      return audioEngine.seek(order.value);
    case "volume":
      return state.setVolume(order.value);
    case "queue": {
      const track = toTrack(order.song);
      if (!track) return;
      state.addToQueue(track);
      return pushToast(tr("Your phone added a song to the queue"), "info");
    }
    case "jump": {
      const track = state.tracks.find((t) => t.id === order.id);
      if (!track) return;
      void audioEngine.unlock();
      return state.playTrackNow(track);
    }
    case "song": {
      const track = toTrack(order.song);
      if (!track) return;
      void audioEngine.unlock();
      state.playTrackNow(track);
      audioEngine.seek(order.at);
      return pushToast(tr("Playing what your phone sent"), "info");
    }
  }
}

/** The songs in the queue after the one playing. */
const waitingAfter = (s: { tracks: Track[]; currentIndex: number }) => s.tracks.slice(s.currentIndex + 1, s.currentIndex + 21);

function host(signal: AbortSignal): () => void {
  const id = newId();
  let sent = { key: "", position: 0, at: 0, playing: false };
  let due: number | null = null;

  // Asked several times a second, so the queue is only read when it has changed.
  let queue: { tracks: Track[]; at: number; key: string } = { tracks: [], at: -1, key: "" };
  const comingKey = (s: { tracks: Track[]; currentIndex: number }) => {
    if (queue.tracks !== s.tracks || queue.at !== s.currentIndex) {
      queue = { tracks: s.tracks, at: s.currentIndex, key: waitingAfter(s).map((t) => t.id).join("|") };
    }
    return queue.key;
  };
  const keyOf = () => {
    const s = usePlayerStore.getState();
    return [s.tracks[s.currentIndex]?.id, s.isPlaying, s.volume, Math.round(s.duration), rateOf(s), mayStart(), comingKey(s)].join("|");
  };

  const report = () => {
    due = null;
    const s = usePlayerStore.getState();
    const track = s.tracks[s.currentIndex];
    const duration = s.duration || track?.duration || 0;
    sent = { key: keyOf(), position: s.progress, at: Date.now(), playing: s.isPlaying };
    void post("report", {
      id,
      song: track && {
        id: track.id, title: track.title, artist: track.artist, source: track.source,
        audioUrl: track.audioUrl, coverUrl: track.coverUrl, duration,
      },
      playing: s.isPlaying && mayStart(),
      ready: mayStart(),
      position: s.progress,
      duration,
      volume: s.volume,
      rate: rateOf(s),
      queue: waitingAfter(s).map((t) => ({ id: t.id, title: t.title, artist: t.artist })),
    }).catch(() => {});
  };
  const soon = () => {
    if (due === null) due = window.setTimeout(report, 150);
  };

  // At once when something changes, or the position jumps.
  const unsubscribe = usePlayerStore.subscribe((s) => {
    const expected = sent.position + (sent.playing ? ((Date.now() - sent.at) / 1000) * rateOf(s) : 0);
    if (keyOf() !== sent.key || Math.abs(s.progress - expected) > 3) soon();
  });
  window.addEventListener("pointerdown", soon, { once: true });

  let watched = false;
  const beat = window.setInterval(() => watched && report(), 5000);

  void (async () => {
    report();
    while (!signal.aborted) {
      try {
        const res = await fetch(`/api/connect/wait?id=${id}`, { signal });
        if (!res.ok) {
          await wait(5000);
          continue;
        }
        const data: { orders: Order[]; watched: boolean } = await res.json();
        for (const order of data.orders) carryOut(order);
        // Someone has just started looking: tell them where things stand.
        if (data.watched && (!watched || !data.orders.length)) report();
        watched = data.watched;
      } catch {
        if (!signal.aborted) await wait(3000);
      }
    }
  })();

  return () => {
    unsubscribe();
    window.clearInterval(beat);
    if (due !== null) window.clearTimeout(due);
    window.removeEventListener("pointerdown", soon);
  };
}

/**
 * One window per browser takes the orders (a browser only allows a few open
 * requests at once). Whichever starts playing takes the job over.
 */
function hostOneWindow(): () => void {
  if (!navigator.locks) {
    const only = new AbortController();
    const end = host(only.signal);
    return () => {
      only.abort();
      end();
    };
  }
  let stopped = false;
  /** Set while this window has the job. */
  let current: AbortController | null = null;
  /** A request still waiting in line. */
  let waiting: AbortController | null = null;

  const ask = (steal: boolean) => {
    waiting?.abort();
    const line = (waiting = steal ? null : new AbortController());
    const mine = new AbortController();
    let end = () => {};
    navigator.locks
      .request("monkey-connect", line ? { signal: line.signal } : { steal: true }, () => {
        // Taken away, or no longer wanted, before it could even begin.
        if (stopped || mine.signal.aborted) return;
        if (waiting === line) waiting = null;
        current = mine;
        end = host(mine.signal);
        // Held for as long as this window hosts.
        return new Promise<void>((done) => mine.signal.addEventListener("abort", () => done()));
      })
      .catch(() => {
        // Taken over by another window: give up the job and get back in line.
        if (!line?.signal.aborted && !stopped) ask(false);
      })
      .finally(() => {
        mine.abort();
        end();
        if (current === mine) current = null;
      });
  };

  ask(false);
  const unsubscribe = usePlayerStore.subscribe((s, before) => {
    if (s.isPlaying && !before.isPlaying && !current) ask(true);
  });
  return () => {
    stopped = true;
    unsubscribe();
    waiting?.abort();
    current?.abort();
  };
}

// ------------------------------------------------------------------- the phone

let lookNow: (() => void) | null = null;

const heard = (player: RemotePlayer | null) => player && { ...player, heard: Date.now() };

async function look() {
  // The queue is only worth its data while the window is showing it.
  const res = await fetchWithin(ANSWER_WITHIN, `/api/connect/state${useUiStore.getState().remoteOpen ? "?full=1" : ""}`);
  const data: { player: RemotePlayer | null } = await res.json();
  if (res.ok) useUiStore.getState().setRemote({ player: heard(data.player) });
}

function watch(): () => void {
  let timer: number | null = null;
  let stopped = false;
  const turn = async () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
    // Offline Only uses no data: it looks only while the window is open.
    const wanted = useUiStore.getState().remoteOpen || !usePlayerStore.getState().offlineOnly;
    if (wanted && document.visibilityState !== "hidden") await look().catch(() => {});
    if (stopped) return;
    // Two looks may overlap: only one next turn is kept.
    if (timer !== null) window.clearTimeout(timer);
    // Often while its window is open, now and then otherwise.
    timer = window.setTimeout(turn, useUiStore.getState().remoteOpen ? 1500 : 10_000);
  };
  lookNow = () => void turn();
  const unsubscribe = useUiStore.subscribe((s, before) => {
    if (s.remoteOpen && !before.remoteOpen) void turn();
  });
  document.addEventListener("visibilitychange", lookNow);
  void turn();
  return () => {
    stopped = true;
    if (timer !== null) window.clearTimeout(timer);
    unsubscribe();
    document.removeEventListener("visibilitychange", lookNow!);
    lookNow = null;
  };
}

/** Presses a button on the computer. */
export async function order(command: Order): Promise<boolean> {
  const { remote, setRemote } = useUiStore.getState();
  // Shown at once; the next look confirms it.
  if (remote?.player) {
    const patch: Partial<RemotePlayer> =
      command.type === "play" || command.type === "pause"
        ? { playing: command.type === "play" }
        : command.type === "seek"
          ? { position: command.value }
          : command.type === "volume"
            ? { volume: command.value }
            : {};
    setRemote({ player: { ...remote.player, ...patch } });
  }
  try {
    const res = await post("order", command);
    if (!res.ok) throw new Error((await res.json().catch(() => null))?.error || tr("The computer did not answer."));
    window.setTimeout(() => lookNow?.(), 400);
    return true;
  } catch (err) {
    pushToast(err instanceof Error ? err.message : tr("The computer did not answer."), "warn");
    return false;
  }
}

/** Carries on here, on this phone, with what the computer is playing. */
export function playHere() {
  const player = useUiStore.getState().remote?.player;
  const track = player?.song && toTrack(player.song);
  if (!player || !track) return;
  void audioEngine.unlock();
  usePlayerStore.getState().playTrackNow(track);
  audioEngine.seek(player.position);
  void order({ type: "pause" });
}

/** Sends a song to the computer; this phone's own song goes quiet. */
export async function playThere(song: Track, at = 0) {
  if (await order({ type: "song", song, at })) {
    usePlayerStore.getState().setIsPlaying(false);
    pushToast(tr("Playing on your computer"), "success");
  }
}

/** Lines a song up on the computer without interrupting it. */
export async function queueThere(song: Track) {
  if (await order({ type: "queue", song })) pushToast(tr("Added to your computer's queue"), "success");
}

// ------------------------------------------------------------------------------

export function startConnect(): () => void {
  // The Android app plays on the phone alone: there is no computer behind it.
  if (isAndroidApp()) return () => {};
  let stop = () => {};
  let stopped = false;
  void (async () => {
    try {
      const res = await fetch("/api/connect/state");
      if (!res.ok || stopped) return;
      const data: { here: boolean; lan: boolean; player: RemotePlayer | null } = await res.json();
      if (stopped) return;
      // Only with phone access on is there anyone to take orders from.
      if (data.here) stop = data.lan ? hostOneWindow() : () => {};
      else {
        useUiStore.getState().setRemote({ player: heard(data.player) });
        stop = watch();
      }
    } catch {
      // no server: nothing to connect to
    }
  })();
  return () => {
    stopped = true;
    stop();
  };
}
