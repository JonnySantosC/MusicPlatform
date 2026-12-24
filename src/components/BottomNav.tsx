// Phones: tabs along the bottom, with everything else under "More".
import { useEffect, useState } from "react";
import {
  Compass, Download, EyeOff, Heart, Home, Library, ListMusic, Menu, Search, Settings,
  Monitor, TrendingUp, Users, Wand2,
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore, type View } from "../store/ui";
import { isAndroidApp } from "../android";
import { Modal } from "./Modal";
import { tr } from "../i18n";

const TABS: [View, string, typeof Home][] = [
  ["home", tr("Home"), Home],
  ["search", tr("Search"), Search],
  ["discover", tr("Discover"), Compass],
  ["playlists", tr("Playlists"), ListMusic],
];

const MORE: [View, string, typeof Home][] = [
  ["library", tr("Library"), Library],
  ["liked", tr("Liked Music"), Heart],
  ["downloaded", tr("Downloaded"), Download],
  ["smart", tr("Smart Playlists"), Wand2],
  ["stats", tr("Your Sound"), TrendingUp],
  ["settings", tr("Settings"), Settings],
];

export function BottomNav() {
  const view = useUiStore((s) => s.view);
  const [more, setMore] = useState(false);
  const privateSession = usePlayerStore((s) => s.privateSession);
  const remote = useUiStore((s) => s.remote !== null);
  const ui = () => useUiStore.getState();

  // The player bar and pop-ups move up to make room.
  useEffect(() => {
    document.body.classList.add("has-bottom-nav");
    return () => document.body.classList.remove("has-bottom-nav");
  }, []);

  const inMore = MORE.some(([id]) => id === view);
  // A playlist that is open belongs to the Playlists tab.
  const tab = view === "playlist" ? "playlists" : view;
  const choose = (run: () => void) => () => {
    setMore(false);
    run();
  };

  return (
    <>
      <nav className="bottom-nav liquid-glass-ios" aria-label={tr("Main")}>
        {TABS.map(([id, label, Icon]) => (
          <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => {
              // The tab you are already on goes back to its top, as on an iPhone.
              if (tab === id) document.querySelector("main")?.scrollTo({ top: 0, behavior: "smooth" });
              ui().go(id);
            }}>
            <Icon size={20} />
            {label}
          </button>
        ))}
        <button aria-current={inMore ? "page" : undefined} aria-haspopup="dialog" onClick={() => setMore(true)}>
          <Menu size={20} />
          {tr("More")}
        </button>
      </nav>

      {more && (
        <Modal title={tr("More")} icon={<Menu size={20} />} onClose={() => setMore(false)}>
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
