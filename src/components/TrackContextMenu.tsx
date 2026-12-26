// The song menu: right-click a song, or press its ⋯ button.
import { mayBeVideo } from "../songAudio";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  Play, ListEnd, ListPlus, Plus, Heart, Download, Trash2, Radio, User,
  Ban, AlarmClockOff, UserX, ListMinus, Info, EyeOff, Share2, Bookmark, Monitor, MonitorUp,
  Disc3, Music2, Timer,
} from "lucide-react";
import { putBack } from "../utils/list";
import { usePlayerStore } from "../store/player";
import { useUiStore, type TrackMenu } from "../store/ui";
import type { Track } from "../store/player";
import { artistName, isBlocked } from "../store/blocking";
import { audioEngine } from "../audio/audioEngine";
import { pushToast, pushUndo } from "../utils/toast";
import { downloadOffline, removeOffline } from "../offline";
import { startRadio } from "../radio";
import { shareSong } from "../shareSong";
import { bookmarkNow } from "../bookmarks";
import { playThere, queueThere } from "../connect";
import { findAlbum } from "../discover";
import { songName } from "../picking";
import { tr } from "../i18n";

async function goToAlbum(track: Track) {
  const { title, artist } = songName(track);
  try {
    const id = await findAlbum(title, artist);
    if (id) useUiStore.getState().openAlbum(id);
    else pushToast(tr("No album found for this song"), "info");
  } catch {
    pushToast(tr("Could not look up the album. Check your connection."), "warn");
  }
}

/**
 * The lowest the menu may reach: the top of the player bar, so it never covers
 * the controls and its repaints stay off the bar's glass.
 */
function menuFloor(): number {
  const safe = parseInt(document.documentElement.style.getPropertyValue("--safe-bottom")) || 0;
  const bottom = window.innerHeight - 8 - safe;
  // The full screen player covers the bar.
  if (document.querySelector(".now-playing-shell")) return bottom;
  const bar = document.querySelector("footer.player-bar")?.getBoundingClientRect();
  // In a very short window the menu needs the whole height.
  return bar && bar.height > 0 && bar.top > 360 ? Math.min(bottom, bar.top - 6) : bottom;
}

export function TrackContextMenu() {
  const menu = useUiStore((s) => s.menu);
  if (!menu) return null;
  // A new key per opening, so position and focus start fresh.
  return <MenuPanel key={`${menu.track.id}:${menu.x}:${menu.y}`} menu={menu} />;
}

function MenuPanel({ menu }: { menu: TrackMenu }) {
  const { track, queueIndex, playlistId } = menu;
  const close = useUiStore((s) => s.closeMenu);
  const isFav = usePlayerStore((s) => s.favorites.includes(track.id));
  const isDownloaded = usePlayerStore((s) => Boolean(s.offlineTracks[track.id]));
  const blocked = usePlayerStore((s) => isBlocked(track, s));
  const leftOutOfMixes = usePlayerStore((s) => s.tasteSkips.includes(track.id));
  const computer = useUiStore((s) => Boolean(s.remote?.player));
  // Followed while the menu is open: the song can change under it.
  const isPlayingThis = usePlayerStore((s) => s.tracks[s.currentIndex]?.id === track.id);
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const panel = useRef<HTMLDivElement>(null);
  // Where the keyboard was, to go back there.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });

  // Keep the whole menu on screen, however many entries it has.
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el) return;
    const floor = menuFloor();
    // A tall menu scrolls rather than reach over the player bar.
    el.style.maxHeight = `${floor - 8}px`;
    setPosition({
      left: Math.max(8, Math.min(menu.x, window.innerWidth - el.offsetWidth - 8)),
      top: Math.max(8, Math.min(menu.y, floor - el.offsetHeight)),
    });
    el.querySelector("button")?.focus({ preventScroll: true });
  }, [menu.x, menu.y]);

  useEffect(() => {
    window.addEventListener("pointerdown", close);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", close);
    };
  }, [close]);

  function onKeyDown(e: React.KeyboardEvent) {
    e.stopPropagation(); // arrows move in the menu, not the volume or song
    // Leaving with Tab closes the menu, as menus do.
    if (e.key === "Escape" || e.key === "Tab") {
      e.preventDefault();
      close();
      opener?.focus?.({ preventScroll: true });
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(panel.current?.querySelectorAll("button") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    items[(at + step + items.length) % items.length]?.focus();
  }

  const player = usePlayerStore.getState();
  const artist = artistName(track.artist);
  // Radio stations and podcasts are not artists with songs.
  const spoken = track.source === "radio" || track.source === "podcast";
  const hasArtist = !spoken && artist !== "" && artist !== "Unknown Artist";

  async function toggleOffline() {
    if (isDownloaded) {
      const ok = await removeOffline(track.id);
      pushToast(ok ? tr("Removed from offline") : tr("Could not remove it."), ok ? "info" : "warn");
      return;
    }
    pushToast(tr("Downloading..."), "info");
    const ok = await downloadOffline(track);
    pushToast(
      ok ? tr("Downloaded \"{title}\" offline", { title: track.title }) : tr("Download failed. Try again."),
      ok ? "success" : "warn"
    );
  }

  function block(days?: number) {
    player.blockSong(track, days);
    pushUndo(
      days ? tr("Snoozed \"{title}\" for {days} days", { title: track.title, days }) : tr("\"{title}\" will not be played", { title: track.title }),
      () => usePlayerStore.getState().unblockSong(track.id)
    );
  }

  function removeFromQueue(index: number) {
    player.removeFromQueue(index);
    pushUndo(tr("Removed from the queue"), () => usePlayerStore.getState().insertInQueue(track, index));
  }

  function removeFromPlaylist(id: string) {
    // As it is now: songs may have been added since the menu opened.
    const before = usePlayerStore.getState().playlists.find((p) => p.id === id)?.tracks;
    if (!before) return;
    player.removeTrackFromPlaylist(id, track.id);
    pushUndo(tr("Removed from the playlist"), () => {
      const now = usePlayerStore.getState().playlists.find((p) => p.id === id)?.tracks;
      if (now) usePlayerStore.getState().setPlaylistTracks(id, putBack(now, before));
    });
  }

  const entry = (icon: ReactNode, label: string, run: () => void, color?: string) => (
    <button
      role="menuitem"
      className="menu-item"
      style={color ? { color } : undefined}
      onClick={() => {
        close();
        run();
      }}
    >
      {icon}
      {label}
    </button>
  );

  return (
    <motion.div
      ref={panel}
      role="menu"
      aria-label={tr("Options for {title}", { title: track.title })}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.12 }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={onKeyDown}
      className="track-menu"
      style={position}
    >
      <div className="track-menu-title">{track.title}</div>

      {entry(<Play size={14} />, tr("Play Now"), () => {
        void audioEngine.unlock();
        player.playTrackNow(track);
      })}
      {computer && entry(<Monitor size={14} />, tr("Play on Computer"), () => void playThere(track))}
      {computer && entry(<MonitorUp size={14} />, tr("Queue on Computer"), () => void queueThere(track))}
      {entry(<ListEnd size={14} />, tr("Play Next"), () => {
        player.playNext(track);
        pushToast(tr("Will play next"), "info");
      })}
      {entry(<ListPlus size={14} />, tr("Add to Queue"), () => {
        player.addToQueue(track);
        pushToast(tr("Added to queue"), "success");
      })}
      {!spoken &&
        entry(<Radio size={14} />, tr("Start Radio from Track"), () => {
          void startRadio(`${track.title} ${track.artist}`, `"${track.title}"`, track);
        })}
      {entry(<Plus size={14} />, tr("Add to Playlist..."), () => useUiStore.getState().pickPlaylist(track))}
      {entry(
        <Heart size={14} fill={isFav ? "#ff4d8d" : "none"} />,
        isFav ? tr("Remove Favorite") : tr("Favorite"),
        () => player.toggleFavorite(track),
        isFav ? "#ff4d8d" : undefined
      )}
      {hasArtist &&
        entry(<User size={14} />, tr("Go to Artist"), () => useUiStore.getState().openArtist(track.artist))}
      {hasArtist && navigator.onLine && !offlineOnly &&
        entry(<Disc3 size={14} />, tr("Go to Album"), () => void goToAlbum(track))}
      {!spoken && entry(<Info size={14} />, tr("Song Info"), () => useUiStore.getState().showInfo(track))}
      {!spoken && mayBeVideo(track) && !offlineOnly &&
        entry(<Music2 size={14} />, tr("Song Version..."), () => useUiStore.getState().setSongVersionFor(track))}
      {track.source !== "radio" &&
        entry(<Timer size={14} />, tr("Start and Stop Times..."), () => useUiStore.getState().setTimesFor(track))}
      {entry(<Share2 size={14} />, tr("Share Song"), () => void shareSong(track))}
      {isPlayingThis &&
        track.source !== "radio" &&
        entry(<Bookmark size={14} />, tr("Bookmark This Moment"), () => bookmarkNow(track.id))}
      {(track.source === "youtube" || track.source === "podcast") &&
        entry(
          <Download size={14} />,
          isDownloaded ? tr("Remove Offline") : tr("Download Offline"),
          () => void toggleOffline()
        )}

      <hr />
      {blocked ? (
        entry(<Ban size={14} />, tr("Allow This Again"), () => {
          player.unblockSong(track.id);
          player.unblockArtist(track.artist);
        })
      ) : (
        <>
          {entry(<AlarmClockOff size={14} />, tr("Snooze for 30 Days"), () => block(30))}
          {entry(<Ban size={14} />, tr("Don't Play This Song"), () => block())}
          {hasArtist &&
            entry(<UserX size={14} />, tr("Don't Play This Artist"), () => {
              player.blockArtist(track.artist);
              pushUndo(tr("{artist} will not be played", { artist }), () =>
                usePlayerStore.getState().unblockArtist(artist)
              );
            })}
        </>
      )}

      {!spoken &&
        entry(<EyeOff size={14} />, leftOutOfMixes ? tr("Use in Recommendations") : tr("Leave Out of Recommendations"), () => {
          player.toggleTasteSkip(track.id);
          pushToast(leftOutOfMixes ? tr("It shapes your mixes again") : tr("Your mixes will ignore this song"), "info");
        })}

      {queueIndex !== undefined &&
        entry(<Trash2 size={14} />, tr("Remove from Queue"), () => {
          // Guests' songs may have moved it since the menu opened.
          const now = usePlayerStore.getState().tracks;
          const at = now[queueIndex]?.id === track.id ? queueIndex : now.findIndex((t) => t.id === track.id);
          if (at >= 0) removeFromQueue(at);
        }, "#ff6b81")}
      {playlistId !== undefined &&
        entry(<ListMinus size={14} />, tr("Remove from Playlist"), () => removeFromPlaylist(playlistId), "#ff6b81")}
    </motion.div>
  );
}
