// "Monkey Connect": a phone sees what the computer is playing and controls it.
//
// A window on the computer reports what it plays and waits here for orders; the
// request is held open until there is one, so a press on the phone arrives at
// once and a window in the background is not slowed down by the browser.

/** How long a window may wait for an order before it asks again. */
const HOLD_MS = 25_000;
/** A window not heard from for this long is gone. */
const GONE_MS = 40_000;
/** After its connection drops, how long it has to come back. */
const RETURN_MS = 6_000;
/** A phone that asked this recently is watching. */
const WATCH_MS = 15_000;
const MAX_WINDOWS = 8;
const MAX_ORDERS = 20;

const ID = /^[A-Za-z0-9-]{8,64}$/;
const text = (value, max) => (typeof value === "string" ? value.slice(0, max) : "");
const number = (value, min, max) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : null;

// Monkey Music's own addresses, or an Internet Archive recording.
const PLAYABLE = /^(\/api\/[A-Za-z0-9]|https:\/\/archive\.org\/)/;

/** A song as it may pass between devices: only addresses Monkey Music itself makes. */
export function connectSong(value) {
  const id = text(value?.id, 200);
  const audioUrl = text(value?.audioUrl, 4000);
  const coverUrl = text(value?.coverUrl, 4000);
  // Dots in a file's name are fine (they are in the query); dots in the path are not.
  if (!id || !PLAYABLE.test(audioUrl) || /\.\.|%2e/i.test(audioUrl.split("?")[0])) return null;
  return {
    id,
    title: text(value.title, 300) || "Untitled",
    artist: text(value.artist, 300) || "Unknown Artist",
    audioUrl,
    coverUrl: /^(\/(?!\/)|https:\/\/)/.test(coverUrl) ? coverUrl : "/icon-512.png",
    duration: number(value.duration, 0, 10_000_000) ?? 0,
    ...(["youtube", "local", "podcast", "radio", "archive"].includes(value.source) && { source: value.source }),
  };
}

/** How many of the songs to come a phone is told about. */
const QUEUE = 20;

/** Names only: a phone picks from these by id, and the computer has the rest. */
const connectQueue = (value) =>
  (Array.isArray(value) ? value.slice(0, QUEUE) : []).flatMap((entry) => {
    const id = text(entry?.id, 200);
    return id ? [{ id, title: text(entry.title, 200) || "Untitled", artist: text(entry.artist, 200) }] : [];
  });

/** What a phone may ask for, or null when the request makes no sense. */
export function connectOrder(body) {
  const type = body?.type;
  if (type === "play" || type === "pause" || type === "next" || type === "prev") return { type };
  if (type === "seek") {
    const value = number(body.value, 0, 10_000_000);
    return value === null ? null : { type, value };
  }
  if (type === "volume") {
    const value = number(body.value, 0, 1);
    return value === null ? null : { type, value };
  }
  if (type === "song") {
    const song = connectSong(body.song);
    return song && { type, song, at: number(body.at, 0, 10_000_000) ?? 0 };
  }
  if (type === "queue") {
    const song = connectSong(body.song);
    return song && { type, song };
  }
  if (type === "jump") {
    const id = text(body.id, 200);
    return id ? { type, id } : null;
  }
  return null;
}

export function createConnect({ now = Date.now, holdMs = HOLD_MS } = {}) {
  /** Windows on the computer that can play, by their id. */
  const windows = new Map();
  let watchedAt = -Infinity;

  const watched = () => now() - watchedAt < WATCH_MS;

  function drop() {
    for (const [id, win] of windows) {
      if (!win.waiting && now() > win.until) windows.delete(id);
    }
  }

  function windowFor(id) {
    drop();
    let win = windows.get(id);
    if (!win) {
      if (windows.size >= MAX_WINDOWS) {
        // Make room by forgetting a window that is not waiting, such as a reloaded one.
        const idle = [...windows].filter(([, w]) => !w.waiting).sort((a, b) => a[1].until - b[1].until)[0];
        if (!idle) return null;
        windows.delete(idle[0]);
      }
      win = { state: null, at: 0, until: 0, startedAt: 0, orders: [], waiting: null };
      windows.set(id, win);
    }
    win.until = Math.max(win.until, now() + GONE_MS);
    return win;
  }

  /** The window that is playing; with none, the one that played last. */
  function active() {
    drop();
    return (
      [...windows.values()]
        .filter((win) => win.state)
        .sort((a, b) => b.state.playing - a.state.playing || b.startedAt - a.startedAt || b.at - a.at)[0] ?? null
    );
  }

  const answer = (win) => {
    const waiting = win.waiting;
    if (!waiting) return;
    win.waiting = null;
    clearTimeout(waiting.timer);
    win.until = now() + GONE_MS;
    waiting.resolve({ orders: win.orders.splice(0), watched: watched() });
  };

  return {
    /** A window says what it is playing. */
    report(body) {
      const win = ID.test(body?.id ?? "") ? windowFor(body.id) : null;
      if (!win) return false;
      const playing = body.playing === true;
      if (playing && !win.state?.playing) win.startedAt = now();
      win.at = now();
      win.state = {
        song: body.song ? connectSong(body.song) : null,
        playing,
        position: number(body.position, 0, 10_000_000) ?? 0,
        duration: number(body.duration, 0, 10_000_000) ?? 0,
        volume: number(body.volume, 0, 1) ?? 1,
        rate: number(body.rate, 0.25, 4) ?? 1,
        // False until the page on the computer has been clicked once.
        ready: body.ready !== false,
        queue: connectQueue(body.queue),
      };
      return true;
    },

    /**
     * Resolves with the orders for this window as soon as there are any.
     * `gone(callback)` tells us if the window hangs up while waiting.
     */
    wait(id, gone = () => {}) {
      const win = ID.test(id ?? "") ? windowFor(id) : null;
      // Null when there is no room: the window should ask again later, not at once.
      if (!win) return Promise.resolve(null);
      // Asked twice: the earlier request is answered, empty-handed.
      answer(win);
      if (win.orders.length) return Promise.resolve({ orders: win.orders.splice(0), watched: watched() });
      return new Promise((resolve) => {
        const timer = setTimeout(() => answer(win), holdMs);
        timer.unref?.();
        const waiting = { resolve, timer };
        win.waiting = waiting;
        gone(() => {
          if (win.waiting !== waiting) return;
          win.waiting = null;
          clearTimeout(timer);
          win.until = now() + RETURN_MS;
          resolve({ orders: [], watched: false });
        });
      });
    },

    /** What a phone sees (the queue only if asked). Looking makes the windows report often. */
    look(full = false) {
      const first = !watched();
      watchedAt = now();
      // Wake them, so the picture is fresh.
      if (first) for (const win of windows.values()) answer(win);
      const win = active();
      if (!win) return null;
      const { state, at } = win;
      const since = state.playing ? ((now() - at) / 1000) * state.rate : 0;
      const position = state.position + since;
      const { queue, ...rest } = state;
      return { ...rest, position: state.duration > 0 ? Math.min(state.duration, position) : position, ...(full && { queue }) };
    },

    /** False when no window on the computer is there to obey. */
    order(body) {
      const order = connectOrder(body);
      const win = order && active();
      if (!win || win.orders.length >= MAX_ORDERS) return false;
      win.orders.push(order);
      answer(win);
      return true;
    },

    /** Lets go of every held request. */
    close() {
      for (const win of windows.values()) answer(win);
      windows.clear();
    },
  };
}
