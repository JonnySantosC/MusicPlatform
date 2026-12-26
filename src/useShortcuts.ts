// The keyboard shortcuts.
import { useEffect } from "react";
import { audioEngine } from "./audio/audioEngine";
import { bookmarkNow } from "./bookmarks";
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";

/** What M brings back. */
let beforeMute = 0.8;

/**
 * Is a window open over the app? Asked of the page itself, so it holds for
 * every window there is, including the ones only one component knows about.
 */
const modalOpen = (which = '[aria-modal="true"]') => document.querySelector(which) !== null;

export function useShortcuts(setShortcutsOpen: React.Dispatch<React.SetStateAction<boolean>>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K works everywhere, also while typing.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        if (!e.repeat) usePlayerStore.getState().toggleSidebar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const ui = useUiStore.getState();
        // Under another window it would open out of sight and swallow the keys.
        if (ui.paletteOpen) ui.setPaletteOpen(false);
        else if (!modalOpen()) ui.setPaletteOpen(true);
        return;
      }
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || "").toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el?.isContentEditable
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // A held key must not flick a switch over and over; seeking and volume
      // (the plain arrows) are the ones meant to repeat.
      if (e.repeat && (!e.code.startsWith("Arrow") || e.shiftKey)) {
        if (e.code === "Space") e.preventDefault();
        return;
      }
      // Letters stay quiet behind an open window ("?" still closes the help).
      if (e.key.length === 1 && e.key !== " " && e.key !== "?" && modalOpen()) {
        return;
      }
      // Nor do space and the arrows reach the player behind one. (Car mode is the player.)
      if ((e.code === "Space" || e.code.startsWith("Arrow")) && modalOpen('[aria-modal="true"]:not(.car-mode)')) {
        return;
      }

      const s = usePlayerStore.getState();
      if (e.key === "?") {
        e.preventDefault();
        // Closes always; opens only when it would not be hidden under another window.
        setShortcutsOpen((open) => !open && !modalOpen());
        return;
      }
      if (
        e.code === "Space" &&
        (tag === "button" ||
          tag === "a" ||
          el?.getAttribute("role") === "button")
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        void audioEngine.unlock();
        s.setIsPlaying(!s.isPlaying);
      } else if (e.code === "ArrowRight" && e.shiftKey) {
        e.preventDefault();
        s.nextTrack();
      } else if (e.code === "ArrowLeft" && e.shiftKey) {
        e.preventDefault();
        s.prevTrack();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        audioEngine.seek(s.duration ? Math.min(s.duration, s.progress + 5) : s.progress + 5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        audioEngine.seek(Math.max(0, s.progress - 5));
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        s.setVolume(Math.min(1, s.volume + 0.05));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        s.setVolume(Math.max(0, s.volume - 0.05));
      } else if (e.key.toLowerCase() === "l") {
        const track = s.tracks[s.currentIndex];
        if (track) s.toggleFavorite(track);
      } else if (e.key.toLowerCase() === "m") {
        if (s.volume > 0) beforeMute = s.volume;
        s.setVolume(s.volume > 0 ? 0 : beforeMute);
      } else if (e.key.toLowerCase() === "f") {
        const open = useUiStore.getState().nowPlayingOpen;
        if (open || s.tracks[s.currentIndex]) useUiStore.getState().setNowPlayingOpen(!open);
      } else if (e.key.toLowerCase() === "e") {
        useUiStore.getState().toggleDrawer("eq");
      } else if (e.key.toLowerCase() === "q") {
        useUiStore.getState().toggleDrawer("queue");
      } else if (e.key.toLowerCase() === "y") {
        s.toggleShowLyrics();
      } else if (e.key.toLowerCase() === "x") {
        s.toggleShuffle();
      } else if (e.key.toLowerCase() === "b") {
        bookmarkNow();
      } else if (e.key.toLowerCase() === "r") {
        s.cycleRepeat();
      } else if (e.key.toLowerCase() === "s") {
        useUiStore.getState().go("stats");
      } else if (/^[0-9]$/.test(e.key)) {
        // 0 is the start, 5 the middle. A live station has no middle.
        if (s.duration > 0 && s.tracks[s.currentIndex]?.source !== "radio") audioEngine.seek((s.duration * Number(e.key)) / 10);
      } else if (e.key === "Escape") {
        useUiStore.getState().setDrawer(null);
        useUiStore.getState().closeMenu();
        setShortcutsOpen(false);
      }
    };
    // Escape leaves the full-screen player when nothing is open on top of it.
    // Heard before anything else, so that the same press cannot first close a
    // window and then the player under it.
    const onEscape = (e: KeyboardEvent) => {
      const { nowPlayingOpen, drawerTab, menu } = useUiStore.getState();
      if (e.key !== "Escape" || e.repeat || !nowPlayingOpen || drawerTab || menu) return;
      if (modalOpen('[aria-modal="true"], [role="menu"], .visuals-only')) return;
      useUiStore.getState().setNowPlayingOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [setShortcutsOpen]);
}
