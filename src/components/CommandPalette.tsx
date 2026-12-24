// Ctrl+K (or Cmd+K): find a song, artist, playlist or action from anywhere.
import { useLostEscape } from "../useLostEscape";
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  Clock, Download, EyeOff, Heart, Home, Keyboard, Library, ListMusic, Maximize2, Moon, Music2, Play, Radio, Search, Settings, Shuffle, SkipBack, SkipForward, Sliders, Sparkles, TrendingUp, User, Users, Wand2, Blend, Car, Gamepad2,
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { knownTracks, topArtists } from "../store/library";
import { artistName } from "../store/blocking";
import { audioEngine } from "../audio/audioEngine";
import { playFlow } from "../flow";
import { startRadio } from "../radio";
import { startDj, stopDj } from "../dj";
import { pipSupported, toggleFloatingPlayer } from "../pip";
import { tr } from "../i18n";

interface Item {
  id: string;
  label: string;
  hint: string;
  icon: ReactNode;
  run: () => void;
}

function actions(showShortcuts: () => void): Item[] {
  const ui = () => useUiStore.getState();
  const player = () => usePlayerStore.getState();
  const item = (label: string, icon: ReactNode, run: () => void): Item => ({
    id: `action:${label}`, label, hint: tr("Action"), icon, run,
  });
  const page = (label: string, icon: ReactNode, run: () => void) => item(tr("Go to {label}", { label }), icon, run);
  return [
    item(tr("Play or Pause"), <Play size={15} />, () => {
      void audioEngine.unlock();
      player().setIsPlaying(!player().isPlaying);
    }),
    item(tr("Next Song"), <SkipForward size={15} />, () => player().nextTrack()),
    item(tr("Previous Song"), <SkipBack size={15} />, () => player().prevTrack()),
    item(tr("Play My Flow"), <Sparkles size={15} />, () => void playFlow()),
    item(tr("Describe a Playlist"), <Sparkles size={15} />, () => ui().setPromptOpen(true)),
    item(tr("DJ On or Off"), <Radio size={15} />, () => (ui().djOn ? stopDj() : void startDj())),
    item(tr("Shuffle On or Off"), <Shuffle size={15} />, () => player().toggleShuffle()),
    item(tr("Sleep Timer: 30 Minutes"), <Moon size={15} />, () => player().startSleepTimer(30)),
    item(tr("Private Session On or Off"), <EyeOff size={15} />, () => player().togglePrivateSession()),
    item(tr("Sing Mode On or Off"), <Music2 size={15} />, () => player().toggleSingMode()),
    ...(pipSupported()
      ? [item(tr("Floating Mini Player"), <Maximize2 size={15} />, () => void toggleFloatingPlayer())]
      : []),
    item(tr("Open Full Screen Player"), <Maximize2 size={15} />, () => ui().setNowPlayingOpen(true)),
    item(tr("Start or Show a Jam"), <Users size={15} />, () => ui().setJamOpen(true)),
    item(tr("Blend with Someone"), <Blend size={15} />, () => ui().setBlend({ code: "" })),
    item(tr("Car Mode"), <Car size={15} />, () => ui().setCarOpen(true)),
    item(tr("Guess the Song"), <Gamepad2 size={15} />, () => ui().setGameOpen(true)),
    item(tr("Samples: Swipe Through New Songs"), <Sparkles size={15} />, () => ui().setSamplesOpen(true)),
    item(tr("Open Queue"), <ListMusic size={15} />, () => ui().setDrawer("queue")),
    item(tr("Open Equalizer"), <Sliders size={15} />, () => ui().setDrawer("eq")),
    page(tr("Home"), <Home size={15} />, () => ui().go("home")),
    page(tr("Search"), <Search size={15} />, () => ui().go("search")),
    page(tr("Charts"), <TrendingUp size={15} />, () => ui().openDiscover("charts")),
    page(tr("New Releases"), <Sparkles size={15} />, () => ui().openDiscover("new")),
    page(tr("Internet Radio"), <Radio size={15} />, () => ui().openDiscover("radio")),
    page(tr("Podcasts"), <Music2 size={15} />, () => ui().openDiscover("podcasts")),
    page(tr("Liked Music"), <Heart size={15} />, () => ui().go("liked")),
    page(tr("Downloaded"), <Download size={15} />, () => ui().go("downloaded")),
    page(tr("Library"), <Library size={15} />, () => ui().go("library")),
    page(tr("Smart Playlists"), <Wand2 size={15} />, () => ui().go("smart")),
    page(tr("Your Sound"), <TrendingUp size={15} />, () => ui().openSound("overview")),
    page(tr("History"), <Clock size={15} />, () => ui().openSound("history")),
    page(tr("Recap"), <Sparkles size={15} />, () => ui().openSound("recap")),
    page(tr("Settings"), <Settings size={15} />, () => ui().go("settings")),
    item(tr("Keyboard Shortcuts"), <Keyboard size={15} />, showShortcuts),
  ];
}

/** Everything that can be found, gathered once each time the box is opened. */
function searchable() {
  const state = usePlayerStore.getState();
  return {
    songs: [...knownTracks(state).values()].map((track) => ({ track, text: `${track.title} ${track.artist}`.toLowerCase() })),
    playlists: state.playlists,
    artists: topArtists(state, 500),
  };
}

function results(query: string, showShortcuts: () => void, found: ReturnType<typeof searchable>): Item[] {
  const all = actions(showShortcuts);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  const matches = (text: string) => words.every((w) => text.toLowerCase().includes(w));

  const ui = useUiStore.getState();
  const songs: Item[] = found.songs
    .filter((s) => matches(s.text))
    .slice(0, 8)
    .map(({ track: t }) => ({
      id: `song:${t.id}`,
      label: t.title,
      hint: artistName(t.artist),
      icon: <Music2 size={15} />,
      run: () => {
        void audioEngine.unlock();
        usePlayerStore.getState().playTrackNow(t);
      },
    }));
  const playlists: Item[] = found.playlists
    .filter((p) => matches(p.name))
    .slice(0, 4)
    .map((p) => ({
      id: `playlist:${p.id}`, label: p.name, hint: tr("Playlist"), icon: <ListMusic size={15} />,
      run: () => ui.openPlaylist(p.id),
    }));
  const artists: Item[] = found.artists
    .filter(matches)
    .slice(0, 4)
    .map((name) => ({
      id: `artist:${name}`, label: name, hint: tr("Artist"), icon: <User size={15} />,
      run: () => ui.openArtist(name),
    }));

  const q = query.trim();
  return [
    ...all.filter((a) => matches(a.label)).slice(0, 5),
    ...playlists,
    ...artists,
    ...songs,
    { id: "search", label: tr("Search YouTube Music for \"{q}\"", { q }), hint: tr("Online"), icon: <Search size={15} />,
      run: () => ui.searchFor(q) },
    { id: "radio", label: tr("Start a \"{q}\" radio mix", { q }), hint: tr("Online"), icon: <Radio size={15} />,
      run: () => void startRadio(q, `"${q}"`) },
  ];
}

export function CommandPalette({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const open = useUiStore((s) => s.paletteOpen);
  return open ? <Panel onShowShortcuts={onShowShortcuts} /> : null;
}

const closePalette = () => useUiStore.getState().setPaletteOpen(false);

function Panel({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const [found] = useState(searchable);
  // Typing comes first; the list catches up.
  const asked = useDeferredValue(query);
  const items = useMemo(() => results(asked, onShowShortcuts, found), [asked, onShowShortcuts, found]);
  const close = closePalette;

  // Read while first drawing: by the time effects run the search box has focus.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => () => before?.focus?.({ preventScroll: true }), [before]);
  const panel = useRef<HTMLDivElement>(null);
  useLostEscape(panel, close);

  useEffect(() => {
    list.current?.children[selected]?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  const run = (item: Item | undefined) => {
    if (!item) return;
    close();
    item.run();
  };

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.stopPropagation();
      close();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setSelected((n) => (n + step + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      // Enter straight after typing means the list for what is in the box.
      run((asked === query ? items : results(query, onShowShortcuts, found))[selected]);
    } else if (e.key === "Tab") {
      e.preventDefault(); // keep typing in the box
    }
  }

  return (
    <div className="palette-backdrop" onClick={close}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={tr("Quick search")}
        className="palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        <input
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls="palette-list"
          aria-activedescendant={items[selected] ? `palette-${selected}` : undefined}
          aria-label={tr("Search songs, artists, playlists and actions")}
          placeholder={tr("Songs, artists, playlists, actions...")}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
          }}
        />
        <ul ref={list} id="palette-list" role="listbox">
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === selected}
              onMouseMove={() => setSelected(i)}
              onClick={() => run(item)}
            >
              {item.icon}
              <span className="ellipsis" style={{ flex: 1 }}>{item.label}</span>
              <small>{item.hint}</small>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
