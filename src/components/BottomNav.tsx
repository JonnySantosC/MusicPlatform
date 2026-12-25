// Phones: tabs along the bottom, with everything else under "More". In a phone
// browser, while a song plays the tabs fold into the one you are on, beside the
// player; a press on it brings them all back. In the Android app they stay put.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  CloudRain, Compass, EyeOff, Home, Library, ListMusic, Menu, Search, Settings,
  Monitor, TrendingUp, Users, Wand2,
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore, type View } from "../store/ui";
import { isAndroidApp } from "../android";
import { Modal } from "./Modal";
import { BackgroundSounds } from "./BackgroundSounds";
import { soundName, useAmbient } from "../ambient";
import { tr } from "../i18n";

const TABS: [View, string, typeof Home][] = [
  ["home", tr("Home"), Home],
  ["search", tr("Search"), Search],
  ["discover", tr("Discover"), Compass],
  ["playlists", tr("Playlists"), ListMusic],
];

const MORE: [View, string, typeof Home][] = [
  ["library", tr("Library"), Library],
  ["smart", tr("Smart Playlists"), Wand2],
  ["stats", tr("Your Sound"), TrendingUp],
  ["settings", tr("Settings"), Settings],
];

/** On its side a phone already has both bars on one line. */
const SIDEWAYS = "(orientation: landscape) and (max-height: 520px)";
const watchSideways = (changed: () => void) => {
  const query = window.matchMedia(SIDEWAYS);
  query.addEventListener("change", changed);
  return () => query.removeEventListener("change", changed);
};

/** Whether the tabs are folded away: when music starts, or the page is scrolled down. */
function useFolded() {
  const [folded, setFolded] = useState(false);
  const sideways = useSyncExternalStore(watchSideways, () => window.matchMedia(SIDEWAYS).matches);
  const hold = useRef(() => {});

  useEffect(() => {
    if (isAndroidApp()) return;
    const playing = () => {
      const s = usePlayerStore.getState();
      return s.isPlaying && s.tracks.length > 0;
    };
    let from = 0;
    // A page that opens where it was left has not been scrolled by anyone.
    let settling = 0;
    // Opened by a press while the page was still gliding: that glide must not
    // fold it again. Held until the page stops, or is taken hold of once more.
    let held = false;
    let still: ReturnType<typeof setTimeout> | undefined;
    const untilStill = () => {
      clearTimeout(still);
      still = setTimeout(() => (held = false), 250);
    };
    hold.current = () => {
      held = true;
      untilStill();
    };
    const onTouch = (e: Event) => {
      if ((e.target as Element).closest?.("main")) held = false;
    };
    const onScroll = (e: Event) => {
      const page = e.target as HTMLElement;
      if (page.tagName !== "MAIN") return;
      const top = page.scrollTop;
      if (held) {
        from = top;
        untilStill();
      } else if (Date.now() < settling || top < from) from = top;
      else if (top - from > 40) {
        from = top;
        if (playing()) setFolded(true);
      }
    };
    document.addEventListener("scroll", onScroll, true);
    document.addEventListener("touchstart", onTouch, { capture: true, passive: true });
    document.addEventListener("wheel", onTouch, { capture: true, passive: true });
    const player = usePlayerStore.subscribe((s, before) => {
      if (!s.tracks.length) setFolded(false);
      else if (s.isPlaying && !before.isPlaying) setFolded(true);
    });
    const pages = useUiStore.subscribe((s, before) => {
      if (s.view !== before.view) settling = Date.now() + 400;
    });
    return () => {
      document.removeEventListener("scroll", onScroll, true);
      document.removeEventListener("touchstart", onTouch, true);
      document.removeEventListener("wheel", onTouch, true);
      clearTimeout(still);
      player();
      pages();
    };
  }, []);

  const on = folded && !sideways;
  useEffect(() => {
    document.body.classList.toggle("dock-folded", on);
    return () => document.body.classList.remove("dock-folded");
  }, [on]);

  const unfold = () => {
    hold.current();
    setFolded(false);
  };
  return { folded: on, unfold };
}

export function BottomNav() {
  const { folded, unfold } = useFolded();
  const view = useUiStore((s) => s.view);
  const [more, setMore] = useState(false);
  const [sounds, setSounds] = useState(false);
  const { sound } = useAmbient();
  const privateSession = usePlayerStore((s) => s.privateSession);
  const remote = useUiStore((s) => s.remote !== null);
  const ui = () => useUiStore.getState();

  // The player bar and pop-ups move up to make room.
  useEffect(() => {
    document.body.classList.add("has-bottom-nav");
    return () => document.body.classList.remove("has-bottom-nav");
  }, []);

  const page = MORE.find(([id]) => id === view);
  // An open playlist, Liked Music and Downloaded are all reached from Playlists.
  const tab = view === "playlist" || view === "liked" || view === "downloaded" ? "playlists" : view;
  // An artist or album page belongs to the tab it was opened from.
  const known = TABS.some(([id]) => id === tab) ? tab : page ? "more" : null;
  const [last, setLast] = useState<string>("home");
  if (known && known !== last) setLast(known);
  const current = known ?? last;
  // Folded, Search has its own button on the right, so the one kept on the left
  // is never a second Search: it is the page you came from.
  const [other, setOther] = useState<string>("home");
  if (known && known !== "search" && known !== other) setOther(known);
  const stays = folded && current === "search" ? other : current;
  // Folded, the one tab left is the page you are on, with its own picture.
  const MoreIcon = folded && page ? page[2] : Menu;
  // Search, pressed while you are on it, starts typing: an iPhone only brings up
  // the keyboard when the box is focused during the press itself.
  const type = () => {
    if (tab === "search") document.querySelector<HTMLInputElement>("main input[data-search-box]")?.focus({ preventScroll: true });
  };
  const choose = (run: () => void) => () => {
    setMore(false);
    run();
  };

  return (
    <>
      <nav className="bottom-nav liquid-glass-ios" aria-label={tr("Main")}>
        {TABS.map(([id, label, Icon]) => (
          <button
            key={id}
            aria-current={current === id ? "page" : undefined}
            aria-label={label}
            aria-expanded={folded && stays === id ? false : undefined}
            data-stays={stays === id || undefined}
            onClick={() => {
              // Folded, the press only opens the bar again.
              if (folded) return unfold();
              if (id === "search") type();
              // The tab you are already on goes back to its top, as on an iPhone.
              if (tab === id) document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
              ui().go(id);
            }}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
        <button
          aria-current={current === "more" ? "page" : undefined}
          aria-label={tr("More")}
          aria-haspopup="dialog"
          aria-expanded={folded && stays === "more" ? false : undefined}
          data-stays={stays === "more" || undefined}
          onClick={() => (folded ? unfold() : setMore(true))}
        >
          <MoreIcon size={20} />
          <span>{tr("More")}</span>
        </button>
      </nav>

      {/* Folded, Search stays in reach on the right, as in Apple Music. */}
      <button
        type="button"
        className="dock-search liquid-glass-ios"
        aria-label={tr("Search")}
        aria-current={tab === "search" ? "page" : undefined}
        onClick={() => {
          type();
          ui().go("search");
          unfold();
        }}
      >
        <Search size={22} />
      </button>

      {more && (
        <Modal title={tr("More")} icon={<Menu size={20} />} className="liquid-glass-ios more-sheet" swipeDown onClose={() => setMore(false)}>
          <div className="more-list">
            {remote && (
              <button className="btn-glass" onClick={choose(() => ui().setRemoteOpen(true))}>
                <Monitor size={17} /> {tr("Your Computer")}
              </button>
            )}
            {MORE.map(([id, label, Icon]) => (
              <button key={id} className="btn-glass" onClick={choose(() => ui().go(id))}>
                <Icon size={17} /> {label}
              </button>
            ))}
            <button className="btn-glass" onClick={choose(() => ui().setPaletteOpen(true))}>
              <Search size={17} /> {tr("Quick Search")}
            </button>
            {/* Opens in place: rain or noise is chosen without leaving the sheet. */}
            <button
              className={`btn-glass ${sound ? "btn-glass-active" : ""}`}
              aria-expanded={sounds}
              onClick={() => setSounds((open) => !open)}
            >
              <CloudRain size={17} /> {tr("Background sounds")}
              {sound ? ` · ${soundName(sound)}` : ""}
            </button>
            {sounds && <BackgroundSounds />}
            <button
              className={`btn-glass ${privateSession ? "btn-glass-active" : ""}`}
              aria-pressed={privateSession}
              onClick={choose(() => usePlayerStore.getState().togglePrivateSession())}
            >
              <EyeOff size={17} /> {tr("Private Session")} {privateSession ? tr("On") : tr("Off")}
            </button>
            {!isAndroidApp() && !remote && (
              <button className="btn-glass" onClick={choose(() => ui().setJamOpen(true))}>
                <Users size={17} /> {tr("Jam")}
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
