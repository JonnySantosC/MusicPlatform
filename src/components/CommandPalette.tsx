// Ctrl+K (or Cmd+K): find a song, artist, playlist or action from anywhere.
import { useLostEscape } from "../useLostEscape";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
    id: `action:${label}`, label, hint: "Action", icon, run,
  });
  const page = (label: string, icon: ReactNode, run: () => void) => item(`Go to ${label}`, icon, run);
  return [
    item("Play or Pause", <Play size={15} />, () => {
      void audioEngine.unlock();
      player().setIsPlaying(!player().isPlaying);
    }),
    item("Next Song", <SkipForward size={15} />, () => player().nextTrack()),
    item("Previous Song", <SkipBack size={15} />, () => player().prevTrack()),
    item("Play My Flow", <Sparkles size={15} />, () => void playFlow()),
    item("Describe a Playlist", <Sparkles size={15} />, () => ui().setPromptOpen(true)),
    item("DJ On or Off", <Radio size={15} />, () => (ui().djOn ? stopDj() : void startDj())),
    item("Shuffle On or Off", <Shuffle size={15} />, () => player().toggleShuffle()),
    item("Sleep Timer: 30 Minutes", <Moon size={15} />, () => player().startSleepTimer(30)),
    item("Private Session On or Off", <EyeOff size={15} />, () => player().togglePrivateSession()),
    item("Sing Mode On or Off", <Music2 size={15} />, () => player().toggleSingMode()),
    ...(pipSupported()
      ? [item("Floating Mini Player", <Maximize2 size={15} />, () => void toggleFloatingPlayer())]
      : []),
    item("Open Full Screen Player", <Maximize2 size={15} />, () => ui().setNowPlayingOpen(true)),
    item("Start or Show a Jam", <Users size={15} />, () => ui().setJamOpen(true)),
    item("Blend with Someone", <Blend size={15} />, () => ui().setBlend({ code: "" })),
    item("Car Mode", <Car size={15} />, () => ui().setCarOpen(true)),
    item("Guess the Song", <Gamepad2 size={15} />, () => ui().setGameOpen(true)),
    item("Samples: Swipe Through New Songs", <Sparkles size={15} />, () => ui().setSamplesOpen(true)),
    item("Open Queue", <ListMusic size={15} />, () => ui().setDrawer("queue")),
    item("Open Equalizer", <Sliders size={15} />, () => ui().setDrawer("eq")),
    page("Home", <Home size={15} />, () => ui().go("home")),
    page("Search", <Search size={15} />, () => ui().go("search")),
    page("Charts", <TrendingUp size={15} />, () => ui().openDiscover("charts")),
    page("New Releases", <Sparkles size={15} />, () => ui().openDiscover("new")),
    page("Internet Radio", <Radio size={15} />, () => ui().openDiscover("radio")),
    page("Podcasts", <Music2 size={15} />, () => ui().openDiscover("podcasts")),
    page("Liked Music", <Heart size={15} />, () => ui().go("liked")),
    page("Downloaded", <Download size={15} />, () => ui().go("downloaded")),
    page("Library", <Library size={15} />, () => ui().go("library")),
    page("Smart Playlists", <Wand2 size={15} />, () => ui().go("smart")),
    page("Your Sound", <TrendingUp size={15} />, () => ui().openSound("overview")),
    page("History", <Clock size={15} />, () => ui().openSound("history")),
    page("Recap", <Sparkles size={15} />, () => ui().openSound("recap")),
    page("Settings", <Settings size={15} />, () => ui().go("settings")),
    item("Keyboard Shortcuts", <Keyboard size={15} />, showShortcuts),
  ];
}

function results(query: string, showShortcuts: () => void): Item[] {
  const all = actions(showShortcuts);
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  const matches = (text: string) => words.every((w) => text.toLowerCase().includes(w));

  const state = usePlayerStore.getState();
  const ui = useUiStore.getState();
  const known = [...knownTracks(state).values()];
  const songs: Item[] = known
    .filter((t) => matches(`${t.title} ${t.artist}`))
    .slice(0, 8)
    .map((t) => ({
      id: `song:${t.id}`,
      label: t.title,
      hint: artistName(t.artist),
      icon: <Music2 size={15} />,
      run: () => {
        void audioEngine.unlock();
        usePlayerStore.getState().playTrackNow(t);
      },
    }));
  const playlists: Item[] = state.playlists
    .filter((p) => matches(p.name))
    .slice(0, 4)
    .map((p) => ({
      id: `playlist:${p.id}`, label: p.name, hint: "Playlist", icon: <ListMusic size={15} />,
      run: () => ui.openPlaylist(p.id),
    }));
  const artists: Item[] = topArtists(state, 500)
    .filter(matches)
    .slice(0, 4)
    .map((name) => ({
      id: `artist:${name}`, label: name, hint: "Artist", icon: <User size={15} />,
      run: () => ui.openArtist(name),
    }));

  const q = query.trim();
  return [
    ...all.filter((a) => matches(a.label)).slice(0, 5),
    ...playlists,
    ...artists,
    ...songs,
    { id: "search", label: `Search YouTube Music for "${q}"`, hint: "Online", icon: <Search size={15} />,
      run: () => ui.searchFor(q) },
    { id: "radio", label: `Start a "${q}" radio mix`, hint: "Online", icon: <Radio size={15} />,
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
  const items = useMemo(() => results(query, onShowShortcuts), [query, onShowShortcuts]);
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
      run(items[selected]);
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
        aria-label="Quick search"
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
          aria-label="Search songs, artists, playlists and actions"
          placeholder="Songs, artists, playlists, actions..."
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
