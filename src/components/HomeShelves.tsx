// Top of Home: pinned favourites, My Flow and the time-of-day mix.
import { useMemo, useState } from "react";
import { Blend, Car, Compass, GalleryVerticalEnd, Gamepad2, Infinity as InfinityIcon, ListMusic, Loader2, Mic, Play, Shuffle, SlidersHorizontal, Sparkles, Sunrise, User, Wand2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { daylist, knownTracks } from "../store/library";
import { CHOICES, quizPool } from "../quiz";
import { artistKey, isBlocked } from "../store/blocking";
import { audioEngine } from "../audio/audioEngine";
import { playFlow } from "../flow";
import { buildWeekly } from "../weekly";
import { topArtists } from "../store/library";
import { pushToast } from "../utils/toast";
import { djSupported, startDj, stopDj } from "../dj";
import { FLOW_TUNES } from "../picking";
import { Choices } from "./Choices";
import { JumpBackIn } from "./JumpBackIn";
import { Releases } from "./Releases";
import { buildDrive } from "../dailyDrive";
import { HOME_CARDS, type HomeCard } from "../homeCards";

const SIZES = [["large", "Large"], ["compact", "Compact"]] as const;

export function HomeShelves() {
  const library = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      favorites: s.favorites,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      offlineTracks: s.offlineTracks,
      playCounts: s.playCounts,
      playHistory: s.playHistory,
    }))
  );
  const pins = usePlayerStore((s) => s.pins);
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const flowTune = usePlayerStore((s) => s.flowTune);
  const djOn = useUiStore((s) => s.djOn);
  const [djBusy, setDjBusy] = useState(false);
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const hasTaste = useMemo(() => topArtists(library, 1).length > 0, [library]);

  async function playWeekly() {
    setWeeklyBusy(true);
    void audioEngine.unlock();
    try {
      const tracks = await buildWeekly();
      if (!usePlayerStore.getState().playMix(tracks)) pushToast("Could not build it. Check your connection.", "warn");
    } finally {
      setWeeklyBusy(false);
    }
  }
  const day = useMemo(() => daylist(library, now), [library, now]);
  const known = useMemo(() => [...knownTracks(library).values()], [library]);
  // The same songs the game would use, so the card never leads to "not enough".
  const blockedSongs = usePlayerStore((s) => s.blockedSongs);
  const blockedArtists = usePlayerStore((s) => s.blockedArtists);
  const quizzable = quizPool(known.filter((t) => !isBlocked(t, { blockedSongs, blockedArtists }))).length >= CHOICES;

  const shelf = pins.flatMap((pin) => {
    if (pin.type === "playlist") {
      const playlist = library.playlists.find((p) => p.id === pin.id);
      if (!playlist) return [];
      return [{ key: `p:${pin.id}`, name: playlist.name, cover: playlist.cover ?? playlist.tracks[0]?.coverUrl, round: false,
        open: () => useUiStore.getState().openPlaylist(pin.id) }];
    }
    const cover = known.find((t) => artistKey(t.artist) === artistKey(pin.id))?.coverUrl;
    return [{ key: `a:${pin.id}`, name: pin.id, cover, round: true,
      open: () => useUiStore.getState().openArtist(pin.id) }];
  });

  const followsShows = usePlayerStore((s) => s.followedShows.length > 0);
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const [driveBusy, setDriveBusy] = useState(false);
  async function playDrive() {
    setDriveBusy(true);
    void audioEngine.unlock(); // while the click still counts
    try {
      const tracks = await buildDrive();
      if (!tracks) pushToast("Nothing new from your shows, or no connection.", "warn");
      else {
        usePlayerStore.getState().replaceQueueAndPlay(tracks, 0);
      }
    } finally {
      setDriveBusy(false);
    }
  }
  const hidden = usePlayerStore((s) => s.hiddenCards);
  const compact = usePlayerStore((s) => s.compactMode);
  const [editing, setEditing] = useState(false);
  // Which boxes there is something to put in.
  const available: Record<HomeCard, boolean> = {
    flow: true,
    weekly: hasTaste,
    dj: djSupported(),
    describe: true,
    blend: true,
    samples: true,
    game: quizzable,
    daylist: day.tracks.length >= 3,
    drive: followsShows && !offlineOnly && known.length >= 3,
  };
  const shows = (id: HomeCard) => available[id] && !hidden.includes(id);

  const play = (list: Track[]) => {
    void audioEngine.unlock();
    usePlayerStore.getState().playMix(list);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px", marginBottom: "clamp(16px, 2vh, 26px)" }}>
      {shelf.length > 0 && (
        <section aria-label="Pinned">
          <div className="eyebrow" style={{ marginBottom: "8px" }}>Pinned</div>
          <div className="pin-row">
            {shelf.map((item) => (
              <button key={item.key} className="btn-glass pin-card" onClick={item.open}>
                <span className={`pin-cover ${item.round ? "pin-cover-round" : ""}`}>
                  {item.cover ? <img src={item.cover} alt="" /> : item.round ? <User size={18} /> : <ListMusic size={18} />}
                </span>
                <span className="ellipsis">{item.name}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <JumpBackIn />

      <Releases />

      <div className="shelf-head">
        <span className="eyebrow">For you</span>
        <button className="btn-glass pill" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <SlidersHorizontal size={14} /> {editing ? "Done" : "Customize"}
        </button>
      </div>
      {editing && (
        <div className="glass-panel home-edit" role="group" aria-label="Customize Home">
          <Choices
            label="Box size"
            options={SIZES}
            value={compact ? "compact" : "large"}
            onPick={(size) => {
              if ((size === "compact") !== compact) usePlayerStore.getState().toggleCompactMode();
            }}
          />
          <div className="pill-row" role="group" aria-label="Boxes shown" style={{ alignItems: "center", fontSize: "0.84rem" }}>
            <span>Show</span>
            {HOME_CARDS.filter(([id]) => available[id]).map(([id, name]) => (
              <button
                key={id}
                className={`btn-glass pill ${hidden.includes(id) ? "" : "btn-glass-active"}`}
                aria-pressed={!hidden.includes(id)}
                onClick={() => usePlayerStore.getState().toggleHomeCard(id)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mix-cards">
        {shows("flow") && (
        <section className="glass-panel mix-card mix-card-flow">
          <InfinityIcon size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>My Flow</h2>
            <p>An endless mix of your favourites and new finds.</p>
          </div>
          <button
            className="pill pill-primary"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              await playFlow();
              setBusy(false);
            }}
          >
            {busy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} Play My Flow
          </button>
          <div style={{ width: "100%" }}>
            <Choices label="Lean" options={FLOW_TUNES} value={flowTune} onPick={(t) => usePlayerStore.getState().setFlowTune(t)} />
          </div>
        </section>
        )}

        {shows("weekly") && (
          <section className="glass-panel mix-card mix-card-night" aria-label="Discover Weekly">
            <Compass size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>Discover Weekly</h2>
              <p>New songs for you, fresh every Monday.</p>
            </div>
            <button className="pill pill-primary" disabled={weeklyBusy} onClick={() => void playWeekly()}>
              {weeklyBusy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} Play
            </button>
          </section>
        )}

        {(shows("dj") || djOn) && (
          <section className="glass-panel mix-card mix-card-evening">
            <Mic size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>Aura DJ</h2>
              <p>Your Flow, with a voice between songs.</p>
            </div>
            <button
              className={djOn ? "btn-glass pill btn-glass-active" : "pill pill-primary"}
              disabled={djBusy}
              aria-pressed={djOn}
              onClick={async () => {
                if (djOn) return stopDj();
                setDjBusy(true);
                await startDj();
                setDjBusy(false);
              }}
            >
              {djBusy ? <Loader2 size={15} className="spin" /> : <Mic size={15} />}
              {djOn ? "Stop DJ" : "Start DJ"}
            </button>
          </section>
        )}

        {shows("describe") && (
        <section className="glass-panel mix-card mix-card-morning">
          <Wand2 size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>Describe a playlist</h2>
            <p>Say what you want to hear and get a list.</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setPromptOpen(true)}>
            <Sparkles size={15} /> Create
          </button>
        </section>
        )}

        {shows("blend") && (
        <section className="glass-panel mix-card mix-card-afternoon" aria-label="Blend">
          <Blend size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>Blend</h2>
            <p>One mix from your taste and someone else's.</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setBlend({ code: "" })}>
            <Blend size={15} /> Start
          </button>
        </section>
        )}

        {shows("samples") && (
        <section className="glass-panel mix-card mix-card-morning" aria-label="Samples">
          <GalleryVerticalEnd size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>Samples</h2>
            <p>Swipe through 30-second clips of songs you do not have.</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setSamplesOpen(true)}>
            <Play size={15} fill="#0a0a0f" /> Open
          </button>
        </section>
        )}

        {shows("game") && (
          <section className="glass-panel mix-card mix-card-evening" aria-label="Guess the Song">
            <Gamepad2 size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>Guess the Song</h2>
              <p>Ten seconds of your own music. Which one is it?</p>
            </div>
            <button className="pill pill-primary" onClick={() => useUiStore.getState().setGameOpen(true)}>
              <Play size={15} fill="#0a0a0f" /> Play
            </button>
          </section>
        )}

        {shows("drive") && (
          <section className="glass-panel mix-card mix-card-afternoon" aria-label="Daily Drive">
            <Car size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>Daily Drive</h2>
              <p>News from your shows, with your songs in between.</p>
            </div>
            <button className="pill pill-primary" disabled={driveBusy} onClick={() => void playDrive()}>
              {driveBusy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} Play
            </button>
          </section>
        )}

        {shows("daylist") && (
          <section className={`glass-panel mix-card daylist mix-card-${day.part}`} aria-label="Daylist">
            <Sunrise size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{day.name}</h2>
              <p>{day.tracks.length} songs you reach for around now.</p>
            </div>
            <button className="pill pill-primary" onClick={() => play(day.tracks)}>
              <Play size={15} fill="#0a0a0f" /> Play
            </button>
            <button className="btn-glass pill" aria-label={`Shuffle ${day.name}`} onClick={() => play(shuffleForPlay(day.tracks))}>
              <Shuffle size={15} />
            </button>
          </section>
        )}
      </div>
    </div>
  );
}
