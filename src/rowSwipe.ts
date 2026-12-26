// Swipe a song sideways on a touch screen: right puts it in the queue, left
// likes it (or takes the like back).
import { usePlayerStore, type Track } from "./store/player";
import { pushToast, pushUndo } from "./utils/toast";
import { tr } from "./i18n";

/** How far the finger must travel before letting go does anything. */
const FAR = 72;
const MOST = 120;

interface Drag {
  el: HTMLElement;
  x: number;
  y: number;
  dx: number;
  sideways: boolean;
  badge: HTMLElement | null;
}

let drag: Drag | null = null;
let swiped: { el: Element; at: number } | null = null;

export function queueBySwipe(track: Track) {
  const store = usePlayerStore.getState();
  if (store.tracks.some((t) => t.id === track.id)) return pushToast(tr("Already in the queue"), "info");
  store.addToQueue(track);
  pushToast(tr("Added to queue"), "success");
}

export function likeBySwipe(track: Track) {
  const liked = () => usePlayerStore.getState().favorites.includes(track.id);
  const was = liked();
  usePlayerStore.getState().toggleFavorite(track);
  pushUndo(was ? tr("Removed \"{title}\" from liked", { title: track.title }) : tr("Liked \"{title}\"", { title: track.title }), () => {
    if (liked() !== was) usePlayerStore.getState().toggleFavorite(track);
  });
}

/** The row goes back, and what was under the finger is taken away. */
function settle() {
  if (!drag) return;
  drag.badge?.remove();
  drag.el.style.transition = "transform 0.2s ease";
  drag.el.style.transform = "";
  drag = null;
}

function move(dx: number) {
  if (!drag) return;
  drag.dx = dx;
  drag.el.style.transform = `translateX(${Math.max(-MOST, Math.min(MOST, dx))}px)`;
  const box = drag.el.getBoundingClientRect();
  if (!drag.badge) {
    drag.badge = document.createElement("div");
    drag.badge.setAttribute("aria-hidden", "true");
    document.body.appendChild(drag.badge);
  }
  const right = dx > 0;
  drag.badge.className = `swipe-badge ${right ? "swipe-queue" : "swipe-like"} ${Math.abs(dx) >= FAR ? "swipe-ready" : ""}`;
  drag.badge.textContent = right ? "+" : "\u2665";
  drag.badge.style.top = `${box.top + box.height / 2}px`;
  // Where the row was, before it moved.
  const home = box.left - Math.max(-MOST, Math.min(MOST, dx));
  drag.badge.style.left = `${right ? home + 4 : home + box.width - 44}px`;
  drag.badge.style.opacity = String(Math.min(1, Math.abs(dx) / FAR));
}

/** Spread onto a song row. */
export function rowSwipe(track: Track, off = false) {
  if (off) return {};
  return {
    "data-swipe": true,
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      settle();
      const finger = e.touches[0];
      // A swipe may start on one of the row's buttons; only controls that are
      // themselves dragged are left alone.
      if (e.touches.length !== 1 || (e.target as Element).closest("input, select, textarea, .drag-handle")) return;
      drag = { el: e.currentTarget, x: finger.clientX, y: finger.clientY, dx: 0, sideways: false, badge: null };
    },
    onTouchMove: (e: React.TouchEvent) => {
      if (!drag) return;
      const dx = e.touches[0].clientX - drag.x;
      const dy = e.touches[0].clientY - drag.y;
      if (!drag.sideways) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) return settle(); // scrolling
        if (Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        drag.sideways = true;
        drag.el.style.transition = "none";
      }
      move(dx);
    },
    onTouchEnd: () => {
      const done = drag;
      settle();
      if (!done?.sideways) return;
      swiped = { el: done.el, at: Date.now() };
      if (Math.abs(done.dx) < FAR) return;
      if (done.dx > 0) queueBySwipe(track);
      else likeBySwipe(track);
    },
    onTouchCancel: settle,
    // The finger lifting after a swipe is not a tap on the song.
    onClickCapture: (e: React.MouseEvent) => {
      if (swiped?.el !== e.currentTarget || Date.now() - swiped.at > 400) return;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}
