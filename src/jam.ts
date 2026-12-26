// The host side of a Jam: tells guests what is playing and queues their songs.
import { usePlayerStore, type Track } from "./store/player";
import { useUiStore } from "./store/ui";
import { youtubeTrack } from "./store/library";
import { isBlocked } from "./store/blocking";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

interface Addition {
  seq: number;
  id: string;
  title: string;
  artist: string;
  duration: number;
  name: string;
}

// Only the window that started the Jam collects songs, even after a reload.
const HOST_FLAG = "monkey-jam-host";

let timer: number | null = null;
const fromGuests = new Set<string>();
/** The last guest song received, so the server can let it go. */
let got = 0;
/** Counts Jams, so an answer on its way for an ended one is let go. */
let session = 0;

function clear() {
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
  fromGuests.clear();
  got = 0;
  session++;
  window.sessionStorage.removeItem(HOST_FLAG);
  useUiStore.getState().setJam(null);
}

/** Guest songs play after the current one, in the order they arrived. */
function queue(addition: Addition) {
  const state = usePlayerStore.getState();
  const track: Track = {
    ...youtubeTrack(addition.id, addition.title, addition.artist),
    duration: addition.duration,
  };
  if (isBlocked(track, state) || state.tracks.some((t) => t.id === track.id)) return;
  fromGuests.add(track.id);
  if (!state.tracks.length) state.replaceQueueAndPlay([track], 0);
  else {
    let at = state.currentIndex + 1;
    while (at < state.tracks.length && fromGuests.has(state.tracks[at].id)) at++;
    state.insertInQueue(track, at);
  }
  useUiStore.getState().addJamSong({ name: addition.name, title: addition.title });
  pushToast(tr("{name} added \"{title}\"", { name: addition.name, title: addition.title }), "success");
}

async function sync() {
  const state = usePlayerStore.getState();
  const current = state.tracks[state.currentIndex];
  const brief = (t: Track) => ({ title: t.title, artist: t.artist });
  const mine = session;
  try {
    const res = await fetch("/api/jam/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        got,
        nowPlaying: current ? brief(current) : null,
        queue: state.tracks.slice(state.currentIndex + 1, state.currentIndex + 16).map(brief),
      }),
    });
    const data = await res.json();
    if (mine !== session || !useUiStore.getState().jam) return; // ended while waiting
    if (data.active === false) {
      clear();
      pushToast(tr("The Jam ended because the server restarted."), "warn");
      return;
    }
    for (const addition of (data.additions as Addition[] | undefined) ?? []) {
      if (addition.seq <= got) continue;
      got = addition.seq;
      queue(addition);
    }
  } catch {
    // The server is briefly away: try again on the next turn.
  }
  if (mine === session && useUiStore.getState().jam) {
    if (timer !== null) window.clearTimeout(timer);
    timer = window.setTimeout(sync, 2000);
  }
}

function begin(url: string) {
  window.sessionStorage.setItem(HOST_FLAG, "1");
  got = 0;
  session++;
  useUiStore.getState().setJam({ url, added: [] });
  void sync();
}

export async function startJam() {
  void audioEngine.unlock(); // so a guest's first song can start by itself
  try {
    const res = await fetch("/api/jam/start", { method: "POST" });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.url) throw new Error(data?.error || tr("Could not start a Jam."));
    begin(data.url);
  } catch (err) {
    pushToast(err instanceof Error ? err.message : tr("Could not start a Jam."), "warn");
  }
}

export async function stopJam() {
  clear();
  await fetch("/api/jam/stop", { method: "POST" }).catch(() => {});
}

/** After a reload, pick the running Jam back up. */
export async function resumeJam() {
  if (!window.sessionStorage.getItem(HOST_FLAG) || useUiStore.getState().jam) return;
  try {
    const data = await (await fetch("/api/jam/status")).json();
    if (data.url) begin(data.url);
    else window.sessionStorage.removeItem(HOST_FLAG);
  } catch {
    // no server: nothing to resume
  }
}
