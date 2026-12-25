// The menu down the side on computers and tablets, open or folded to its icons.
import { useState, type ReactNode } from "react";
import {
  Compass, Download, EyeOff, Heart, Home, Keyboard, Library, ListMusic, Minimize2, Monitor,
  PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, TrendingUp, Users, Wand2,
} from "lucide-react";
import { PlaylistFolders } from "./PlaylistFolders";
import { arrangePlaylists, PLAYLIST_SORTS, useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { usePlayerStore, type Playlist } from "../store/player";
import { useUiStore, type View } from "../store/ui";
import { isAndroidApp } from "../android";
import { pushToast } from "../utils/toast";
import { tr, trn } from "../i18n";

type SideTool = false | null | { name: string; hint?: string; icon: ReactNode; run: () => void; on?: boolean; wide?: boolean };

export function Sidebar({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const playlists = usePlayerStore((s) => s.playlists);
  const rail = usePlayerStore((s) => s.sidebarCollapsed);
  const glass = usePlayerStore((s) => s.iosLiquidGlass !== false);
  const privateSession = usePlayerStore((s) => s.privateSession);
  const activeNav = useUiStore((s) => s.view);
  const selectedPlaylistId = useUiStore((s) => s.playlistId);
  const jamRunning = useUiStore((s) => s.jam !== null);
  // A phone or tablet using the computer's link: it can control the computer.
  const remote = useUiStore((s) => s.remote !== null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");
  const sort = useSorting("playlists", PLAYLIST_SORTS);
  const listed = arrangePlaylists(playlists, sort.by, sort.reverse);
  const { go, openPlaylist, setPaletteOpen } = useUiStore.getState();

  function create(e: React.SyntheticEvent) {
    e.preventDefault();
    const clean = title.trim();
    if (!clean) return;
    const id = usePlayerStore.getState().createPlaylist(clean);
    setTitle("");
    setCreating(false);
    openPlaylist(id);
    pushToast(tr("Playlist \"{clean}\" created", { clean }), "success");
  }

  const places: { id: View; label: string; icon: typeof Home }[] = [
    { id: "home", label: tr("Home"), icon: Home },
    { id: "search", label: tr("Search"), icon: Search },
    { id: "discover", label: tr("Discover"), icon: Compass },
    { id: "liked", label: tr("Liked Music"), icon: Heart },
    { id: "downloaded", label: tr("Downloaded"), icon: Download },
    { id: "library", label: tr("Library"), icon: Library },
    // The full list is below when the sidebar is open.
    ...(rail ? [{ id: "playlists" as const, label: tr("Playlists"), icon: ListMusic }] : []),
    { id: "smart", label: tr("Smart Playlists"), icon: Wand2 },
    { id: "stats", label: tr("Your Sound"), icon: TrendingUp },
    { id: "settings", label: tr("Settings"), icon: Settings },
  ];

  const tools: SideTool[] = [
    // Folded, the Search icon is enough, and "?" still shows the shortcuts.
    !rail && { name: tr("Quick Search"), hint: tr("Quick search (Ctrl+K)"), icon: <Search size={14} />, run: () => setPaletteOpen(true), wide: true },
    remote && { name: tr("Computer"), icon: <Monitor size={14} />, run: () => useUiStore.getState().setRemoteOpen(true) },
    // A Jam is started on the computer itself.
    !isAndroidApp() && !remote && {
      name: jamRunning ? tr("Jam On") : tr("Jam"), hint: tr("Let friends on your Wi-Fi add songs"), icon: <Users size={14} />,
      run: () => useUiStore.getState().setJamOpen(true), on: jamRunning,
    },
    privateSession && {
      name: tr("Private Session"), hint: tr("Nothing you play is remembered. Click to turn off."), icon: <EyeOff size={14} />,
      run: () => usePlayerStore.getState().togglePrivateSession(), on: true, wide: true,
    },
    { name: tr("Mini"), hint: tr("Switch to compact Mini-Player Widget"), icon: <Minimize2 size={14} />, run: () => usePlayerStore.getState().toggleMiniPlayerMode() },
    !rail && { name: tr("Keys"), hint: tr("Keyboard Shortcuts (?)"), icon: <Keyboard size={14} />, run: onShowShortcuts },
  ];

  return (
    <aside className={`sidebar ${rail ? "sidebar-rail" : ""} ${glass ? "liquid-glass-ios" : "glass-panel"}`}>
      <div className="side-head">
        {!rail && <div className="side-brand" translate="no">Monkey Music</div>}
        <button
          className="btn-glass side-toggle"
          onClick={() => usePlayerStore.getState().toggleSidebar()}
          aria-label={rail ? tr("Expand sidebar") : tr("Collapse sidebar")}
          aria-expanded={!rail}
          title={`${rail ? tr("Expand sidebar") : tr("Collapse sidebar")} (Ctrl+B)`}
        >
          {rail ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      {places.map(({ id, label, icon: Icon }) => {
        const active = activeNav === id;
        return (
          <button
            key={id}
            onClick={() => go(id)}
            className={`side-item btn-glass ${active ? "btn-glass-active" : ""}`}
            aria-label={rail ? label : undefined}
            aria-current={active ? "page" : undefined}
            title={rail ? label : undefined}
          >
            <Icon size={17} fill={id === "liked" && active ? "#ff4d8d" : "none"} />
            {!rail && label}
          </button>
        );
      })}

      <div className="side-tools">
        {tools.map(
          (tool) =>
            tool && (
              <button
                key={tool.name}
                className={`btn-glass side-tool ${tool.wide ? "side-tool-wide" : ""} ${tool.on ? "btn-glass-active" : ""}`}
                onClick={tool.run}
                aria-label={rail ? tool.name : undefined}
                title={rail ? tool.name : tool.hint}
              >
                {tool.icon}
                {!rail && <span>{tool.name}</span>}
              </button>
            )
        )}
      </div>

      <div className="side-playlists">
        <div className="side-playlists-head">
          <span className="side-label">{tr("Playlists")}</span>
          <button
            onClick={() => {
              // Naming one needs room to type.
              if (rail) usePlayerStore.getState().toggleSidebar();
              setCreating((v) => rail || !v);
            }}
            className="btn-glass side-add"
            aria-label={tr("Create playlist")}
            title={tr("Create playlist")}
          >
            <Plus size={14} />
          </button>
        </div>

        {creating && !rail && (
          <form onSubmit={create} className="side-form">
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Playlist name...")} autoFocus />
            <button type="submit">{tr("Add")}</button>
          </form>
        )}

        {playlists.length > 1 && !rail && (
          <div className="side-sort">
            <SortControl
              label={tr("Sort playlists")}
              sort={sort}
              options={[
                ["custom", tr("Date created")],
                ["name", tr("Name")],
                ["songs", tr("Most songs")],
              ]}
            />
          </div>
        )}

        <div className="side-list">
          {rail ? (
            listed.map((pl) => {
              const cover = pl.cover ?? pl.tracks[0]?.coverUrl;
              return (
                <button
                  key={pl.id}
                  onClick={() => openPlaylist(pl.id)}
                  className={`btn-glass side-cover ${activeNav === "playlist" && selectedPlaylistId === pl.id ? "btn-glass-active" : ""}`}
                  aria-label={pl.name}
                  title={pl.name}
                >
                  {cover ? <img src={cover} alt="" /> : <ListMusic size={16} />}
                </button>
              );
            })
          ) : playlists.length === 0 ? (
            <div className="side-none">{tr("No playlists yet. Click + above or save from any track.")}</div>
          ) : (
            <PlaylistFolders
              playlists={listed}
              item={(pl) => (
                <SidePlaylist
                  key={pl.id}
                  playlist={pl}
                  active={activeNav === "playlist" && selectedPlaylistId === pl.id}
                />
              )}
            />
          )}
        </div>
      </div>
    </aside>
  );
}

function SidePlaylist({ playlist, active }: { playlist: Playlist; active: boolean }) {
  const cover = playlist.cover ?? playlist.tracks[0]?.coverUrl;
  return (
    <button
      onClick={() => useUiStore.getState().openPlaylist(playlist.id)}
      className={`btn-glass side-playlist ${active ? "btn-glass-active side-playlist-active" : ""}`}
    >
      {cover ? (
        <img src={cover} alt="" className="side-art" />
      ) : (
        <div className="side-art side-art-blank">
          <ListMusic size={14} />
        </div>
      )}
      <div className="side-playlist-text">
        <div className="side-playlist-name">{playlist.name}</div>
        <div className="side-playlist-count">{trn(playlist.tracks.length, "{n} song", "{n} songs")}</div>
      </div>
    </button>
  );
}
