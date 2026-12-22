// Phones: tabs along the bottom, with everything else under "More".
import { useEffect, useState } from "react";
import {
  Compass, Download, EyeOff, Heart, Home, Library, ListMusic, Menu, Search, Settings,
  TrendingUp, Users, Wand2,
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore, type View } from "../store/ui";
import { isAndroidApp } from "../android";
import { Modal } from "./Modal";
import { PlaylistFolders } from "./PlaylistFolders";

const TABS: [View, string, typeof Home][] = [
  ["home", "Home", Home],
  ["search", "Search", Search],
  ["discover", "Discover", Compass],
  ["library", "Library", Library],
];

const MORE: [View, string, typeof Home][] = [
  ["liked", "Liked Music", Heart],
  ["downloaded", "Downloaded", Download],
  ["smart", "Smart Playlists", Wand2],
  ["stats", "Your Sound", TrendingUp],
  ["settings", "Settings", Settings],
];

export function BottomNav() {
  const view = useUiStore((s) => s.view);
  const playlistId = useUiStore((s) => s.playlistId);
  const playlists = usePlayerStore((s) => s.playlists);
  const [more, setMore] = useState(false);
  const privateSession = usePlayerStore((s) => s.privateSession);
  const ui = () => useUiStore.getState();

  // The player bar and pop-ups move up to make room.
  useEffect(() => {
    document.body.classList.add("has-bottom-nav");
    return () => document.body.classList.remove("has-bottom-nav");
  }, []);

  const inMore = view === "playlist" || MORE.some(([id]) => id === view);
  const choose = (run: () => void) => () => {
    setMore(false);
    run();
  };

  return (
    <>
      <nav className="bottom-nav" aria-label="Main">
        {TABS.map(([id, label, Icon]) => (
          <button key={id} aria-current={view === id ? "page" : undefined} onClick={() => ui().go(id)}>
            <Icon size={20} />
            {label}
          </button>
        ))}
        <button aria-current={inMore ? "page" : undefined} aria-haspopup="dialog" onClick={() => setMore(true)}>
          <Menu size={20} />
          More
        </button>
      </nav>

      {more && (
        <Modal title="More" icon={<Menu size={20} />} onClose={() => setMore(false)}>
          <div className="more-list">
            {MORE.map(([id, label, Icon]) => (
              <button key={id} className="btn-glass" onClick={choose(() => ui().go(id))}>
                <Icon size={17} /> {label}
              </button>
            ))}
            <button className="btn-glass" onClick={choose(() => ui().setPaletteOpen(true))}>
              <Search size={17} /> Quick Search
            </button>
            <button
              className={`btn-glass ${privateSession ? "btn-glass-active" : ""}`}
              aria-pressed={privateSession}
              onClick={choose(() => usePlayerStore.getState().togglePrivateSession())}
            >
              <EyeOff size={17} /> Private Session {privateSession ? "On" : "Off"}
            </button>
            {!isAndroidApp() && (
              <button className="btn-glass" onClick={choose(() => ui().setJamOpen(true))}>
                <Users size={17} /> Jam
              </button>
            )}
          </div>
          {playlists.length > 0 && (
            <>
              <div className="eyebrow">Playlists</div>
              <div className="more-list">
                <PlaylistFolders
                  playlists={playlists}
                  item={(p) => (
                    <button
                      key={p.id}
                      className={`btn-glass ${view === "playlist" && playlistId === p.id ? "btn-glass-active" : ""}`}
                      onClick={choose(() => ui().openPlaylist(p.id))}
                    >
                      <ListMusic size={17} /> <span className="ellipsis">{p.name}</span>
                    </button>
                  )}
                />
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
