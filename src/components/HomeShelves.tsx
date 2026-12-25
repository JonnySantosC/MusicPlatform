// Top of Home: pinned favourites, what is made for you, then Quick Picks.
import { stillWanted } from "../stillWanted";
import { useMemo, useState } from "react";
import { Blend, Car, Compass, GalleryVerticalEnd, Gamepad2, Infinity as InfinityIcon, ListMusic, Loader2, Mic, Play, Shuffle, SlidersHorizontal, Sparkles, Sunrise, User, Wand2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { daylist, knownTracks, quickPicks } from "../store/library";
import { CHOICES, quizPool } from "../quiz";
import { artistKey, artistName, isBlocked } from "../store/blocking";
import { songMenu } from "../songMenu";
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
import { tr, trn } from "../i18n";
import { useHour } from "../useHour";

const SIZES = [["large", tr("Large")], ["compact", tr("Compact")]] as const;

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
  // Moves on with the hour, so a page left open over midnight is not yesterday's.
  const now = useHour().getTime();
  const [busy, setBusy] = useState(false);
  const flowTune = usePlayerStore((s) => s.flowTune);
  const djOn = useUiStore((s) => s.djOn);
  const [djBusy, setDjBusy] = useState(false);
  const [weeklyBusy, setWeeklyBusy] = useState(false);
  const hasTaste = useMemo(() => topArtists(library, 1).length > 0, [library]);

  async function playWeekly() {
    setWeeklyBusy(true);
    void audioEngine.unlock();
    const wanted = stillWanted();
    try {
      const tracks = await buildWeekly();
      if (wanted() && !usePlayerStore.getState().playMix(tracks)) pushToast(tr("Could not build it. Check your connection."), "warn");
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
    const wanted = stillWanted();
    try {
      const tracks = await buildDrive();
      if (!wanted()) return;
      if (!tracks) pushToast(tr("Nothing new from your shows, or no connection."), "warn");
      else {
        usePlayerStore.getState().replaceQueueAndPlay(tracks, 0);
      }
    } finally {
      setDriveBusy(false);
    }
  }
  // Chosen when Home opens, so the boxes do not shuffle about under your finger.
  const picks = useMemo(() => {
    const allowed = (t: Track) => !isBlocked(t, { blockedSongs, blockedArtists }) && (!offlineOnly || t.id in library.offlineTracks);
    return quickPicks(library, now, Infinity).filter(allowed).slice(0, 12);
  }, [library, now, offlineOnly, blockedSongs, blockedArtists]);
  const hidden = usePlayerStore((s) => s.hiddenCards);
  const compact = usePlayerStore((s) => s.compactMode);
  const [editing, setEditing] = useState(false);
  // Which boxes there is something to put in.
  const available: Record<HomeCard, boolean> = {
    picks: picks.length >= 4,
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
        <section aria-label={tr("Pinned")}>
          <div className="eyebrow" style={{ marginBottom: "8px" }}>{tr("Pinned")}</div>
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
        <span className="eyebrow">{tr("For you")}</span>
        <button className="btn-glass pill" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <SlidersHorizontal size={14} /> {editing ? tr("Done") : tr("Customize")}
        </button>
      </div>
      {editing && (
        <div className="glass-panel home-edit" role="group" aria-label={tr("Customize Home")}>
          <Choices
            label={tr("Box size")}
            options={SIZES}
            value={compact ? "compact" : "large"}
            onPick={(size) => {
              if ((size === "compact") !== compact) usePlayerStore.getState().toggleCompactMode();
            }}
          />
          <div className="pill-row" role="group" aria-label={tr("Boxes shown")} style={{ alignItems: "center", fontSize: "0.84rem" }}>
            <span>{tr("Show")}</span>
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
            <h2>{tr("My Flow")}</h2>
            <p>{tr("An endless mix of your favourites and new finds.")}</p>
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
            {busy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} {tr("Play My Flow")}
          </button>
          <div style={{ width: "100%" }}>
            <Choices label={tr("Lean")} options={FLOW_TUNES} value={flowTune} onPick={(t) => usePlayerStore.getState().setFlowTune(t)} />
          </div>
        </section>
        )}

        {shows("weekly") && (
          <section className="glass-panel mix-card mix-card-night" aria-label={tr("Discover Weekly")}>
            <Compass size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{tr("Discover Weekly")}</h2>
              <p>{tr("New songs for you, fresh every Monday.")}</p>
            </div>
            <button className="pill pill-primary" disabled={weeklyBusy} onClick={() => void playWeekly()}>
              {weeklyBusy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} {tr("Play")}
            </button>
          </section>
        )}

        {(shows("dj") || djOn) && (
          <section className="glass-panel mix-card mix-card-evening">
            <Mic size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{tr("Monkey DJ")}</h2>
              <p>{tr("Your Flow, with a voice between songs.")}</p>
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
              {djOn ? tr("Stop DJ") : tr("Start DJ")}
            </button>
          </section>
        )}

        {shows("describe") && (
        <section className="glass-panel mix-card mix-card-morning">
          <Wand2 size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{tr("Describe a playlist")}</h2>
            <p>{tr("Say what you want to hear and get a list.")}</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setPromptOpen(true)}>
            <Sparkles size={15} /> {tr("Create")}
          </button>
        </section>
        )}

        {shows("blend") && (
        <section className="glass-panel mix-card mix-card-afternoon" aria-label={tr("Blend")}>
          <Blend size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{tr("Blend")}</h2>
            <p>{tr("One mix from your taste and someone else's.")}</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setBlend({ code: "" })}>
            <Blend size={15} /> {tr("Start")}
          </button>
        </section>
        )}

        {shows("samples") && (
        <section className="glass-panel mix-card mix-card-morning" aria-label={tr("Samples")}>
          <GalleryVerticalEnd size={26} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2>{tr("Samples")}</h2>
            <p>{tr("Swipe through 30-second clips of songs you do not have.")}</p>
          </div>
          <button className="pill pill-primary" onClick={() => useUiStore.getState().setSamplesOpen(true)}>
            <Play size={15} fill="#0a0a0f" /> {tr("Open")}
          </button>
        </section>
        )}

        {shows("game") && (
          <section className="glass-panel mix-card mix-card-evening" aria-label={tr("Guess the Song")}>
            <Gamepad2 size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{tr("Guess the Song")}</h2>
              <p>{tr("Ten seconds of your own music. Which one is it?")}</p>
            </div>
            <button className="pill pill-primary" onClick={() => useUiStore.getState().setGameOpen(true)}>
              <Play size={15} fill="#0a0a0f" /> {tr("Play")}
            </button>
          </section>
        )}

        {shows("drive") && (
          <section className="glass-panel mix-card mix-card-afternoon" aria-label={tr("Daily Drive")}>
            <Car size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{tr("Daily Drive")}</h2>
              <p>{tr("News from your shows, with your songs in between.")}</p>
            </div>
            <button className="pill pill-primary" disabled={driveBusy} onClick={() => void playDrive()}>
              {driveBusy ? <Loader2 size={15} className="spin" /> : <Play size={15} fill="#0a0a0f" />} {tr("Play")}
            </button>
          </section>
        )}

        {shows("daylist") && (
          <section className={`glass-panel mix-card daylist mix-card-${day.part}`} aria-label={tr("Daylist")}>
            <Sunrise size={26} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2>{day.name}</h2>
              <p>{trn(day.tracks.length, "{n} song you reach for around now.", "{n} songs you reach for around now.")}</p>
            </div>
            <button className="pill pill-primary" onClick={() => play(day.tracks)}>
              <Play size={15} fill="#0a0a0f" /> {tr("Play")}
            </button>
            <button className="btn-glass pill" aria-label={tr("Shuffle {name}", { name: day.name })} onClick={() => play(shuffleForPlay(day.tracks))}>
              <Shuffle size={15} />
            </button>
          </section>
        )}
      </div>

      {shows("picks") && (
        <section aria-label={tr("Quick Picks")}>
          <div className="shelf-head">
            <span className="eyebrow">{tr("Quick Picks")}</span>
            <button
              className="btn-glass pill"
              onClick={() => {
                void audioEngine.unlock();
                usePlayerStore.getState().replaceQueueAndPlay(picks, 0);
              }}
            >
              <Play size={14} /> {tr("Play All")}
            </button>
          </div>
          <div className="quick-picks">
            {picks.map((track, index) => (
              <button
                key={track.id}
                {...songMenu(track)}
                className="btn-glass quick-pick"
                onClick={() => {
                  void audioEngine.unlock();
                  usePlayerStore.getState().replaceQueueAndPlay(picks, index);
                }}
              >
                <img src={track.coverUrl} alt="" loading="lazy" />
                <span>
                  <span className="ellipsis">{track.title}</span>
                  <span className="ellipsis">{artistName(track.artist)}</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
