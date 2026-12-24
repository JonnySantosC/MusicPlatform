// The Home page. It listens to the player itself, so a like or a new play redraws
// this page rather than the whole app.
import { useEffect, useMemo, useState } from "react";
import { Clock, Heart, Loader2, Pause, Play, Radio, Save, Sparkles } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { HomeShelves } from "./HomeShelves";
import { QueueGrid } from "./QueueGrid";
import { RemoteCard } from "./RemotePanel";
import { ArtistLink, MoreButton } from "./SongActions";
import { songMenu } from "../songMenu";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { audioEngine } from "../audio/audioEngine";
import { startRadio as playRadio } from "../radio";
import { getDailyMixes } from "../dailyMixes";
import { greeting } from "../homeCards";
import { profileId, readRegistry } from "../profiles";
import { pushToast } from "../utils/toast";
import { tr, locale } from "../i18n";

/** The time, moved on when the hour changes: an app left open says the right greeting. */
function useHour() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const look = () =>
      setNow((before) => {
        const time = new Date();
        return time.getHours() === before.getHours() && time.toDateString() === before.toDateString() ? before : time;
      });
    const timer = window.setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return now;
}

export function HomePage({ isMobile }: { isMobile: boolean }) {
  const { currentTrack, isPlaying, liked, recentlyPlayed, playCounts, favoriteTracks, queued, glass } = usePlayerStore(
    useShallow((s) => {
      const current = s.tracks[s.currentIndex] ?? null;
      return {
        currentTrack: current,
        isPlaying: s.isPlaying,
        liked: current ? s.favorites.includes(current.id) : false,
        recentlyPlayed: s.recentlyPlayed,
        playCounts: s.playCounts,
        favoriteTracks: s.favoriteTracks,
        queued: s.tracks.length,
        glass: s.iosLiquidGlass !== false,
      };
    })
  );
  const radioSeed = useUiStore((s) => s.homeSeed);
  const radioLoading = useUiStore((s) => s.homeSeedBusy);
  const { setHomeSeed, go, setNowPlayingOpen } = useUiStore.getState();
  const panel = glass ? "liquid-glass-ios" : "glass-panel";

  // Read again on each visit, so a new name shows; the time moves by itself.
  const now = useHour();
  const hello = useMemo(() => greeting(now, readRegistry().list.find((p) => p.id === profileId)?.name), [now]);
  // "Made For You": personal daily mixes, the same all day.
  const dailyMixes = useMemo(
    () => getDailyMixes(playCounts, [...new Set(favoriteTracks.map((t) => t.artist).filter(Boolean))]),
    [playCounts, favoriteTracks]
  );

  async function startRadio(customSeed?: string) {
    const seed =
      customSeed?.trim() ||
      radioSeed.trim() ||
      (currentTrack ? `${currentTrack.title} ${currentTrack.artist}` : "chill synthwave electronic");
    useUiStore.getState().setHomeSeedBusy(true);
    const typed = customSeed?.trim() || radioSeed.trim();
    // With nothing typed, the station is about the song that is on.
    await playRadio(seed, `"${typed || currentTrack?.title || tr("your mix")}"`, typed ? undefined : (currentTrack ?? undefined));
    useUiStore.getState().setHomeSeedBusy(false);
  }

  function saveRadioAsPlaylist() {
    const { tracks, createPlaylistWithTracks } = usePlayerStore.getState();
    if (tracks.length === 0) {
      pushToast(tr("Queue is empty — start a mix or play a song first"), "warn");
      return;
    }
    const label =
      radioSeed.trim() ||
      (currentTrack
        ? tr("Mix: {title}", { title: currentTrack.title })
        : tr("Radio Mix {time}", { time: new Date().toLocaleTimeString(locale()) }));
    const id = createPlaylistWithTracks(label, tracks);
    useUiStore.getState().openPlaylist(id);
    pushToast(tr("Saved {n} tracks to playlist \"{label}\"", { n: tracks.length, label }), "success");
  }

  return (
    <>
      <header className="home-header">
        <h1>{hello}</h1>
        <p>
          {isMobile
            ? tr("Tap a song to play it, or ⋯ for more.")
            : tr("Right-click any track for quick actions. Press ? for shortcuts.")}
        </p>
      </header>

      <RemoteCard />
      <HomeShelves />

      <section className="home-mixes">
        <div className="home-mixes-head">
          <span className="home-mixes-title">
            <Sparkles size={15} /> {tr("Made For You")}
          </span>
          <span className="home-mixes-note">{tr("Daily mixes — new picks every day")}</span>
        </div>
        <div className="home-mixes-list">
          {dailyMixes.map((m) => (
            <button key={m.label} onClick={() => startRadio(m.seed)} disabled={radioLoading} className="btn-glass home-mix">
              <Radio size={14} />
              <span>{m.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section className={`home-radio ${panel}`}>
        <Radio size={18} className="home-radio-icon" />
        <input
          value={radioSeed}
          onChange={(e) => setHomeSeed(e.target.value)}
          placeholder={tr("Start a Radio Mix from any artist / vibe (or leave blank to use current song)...")}
        />
        <button onClick={() => startRadio()} disabled={radioLoading} className="white-pill home-radio-play">
          {radioLoading ? <Loader2 size={15} className="spin" /> : <Radio size={15} />}
          {tr("Play Radio Mix")}
        </button>
        <button
          onClick={saveRadioAsPlaylist}
          className="btn-glass home-radio-save"
          title={tr("Save current radio mix / queue as a Playlist")}
        >
          <Save size={15} /> {tr("Save Mix")}
        </button>
      </section>

      {recentlyPlayed.length > 0 && (
        <section className="home-recent">
          <h3>
            <Clock size={15} /> {tr("Recently Played")}
          </h3>
          <div className="home-recent-list">
            {recentlyPlayed.map((track) => (
              <button
                key={`recent-${track.id}`}
                onClick={() => {
                  void audioEngine.unlock();
                  usePlayerStore.getState().playTrackNow(track);
                }}
                {...songMenu(track)}
                className={`home-recent-card ${panel}`}
              >
                <img src={track.coverUrl} alt={track.title} />
                <div className="home-recent-title">{track.title}</div>
                <div className="home-recent-artist">{track.artist}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      {currentTrack ? (
        <section className={`home-now ${panel}`}>
          <img src={currentTrack.coverUrl} alt={currentTrack.title} onClick={() => setNowPlayingOpen(true)} />
          <div className="home-now-text">
            <div className="home-now-state">{isPlaying ? tr("PLAYING NOW") : tr("PAUSED")}</div>
            <h2>{currentTrack.title}</h2>
            <p>
              <ArtistLink artist={currentTrack.artist} />
            </p>
            <div className="home-now-actions">
              <button
                onClick={() => {
                  void audioEngine.unlock();
                  usePlayerStore.getState().setIsPlaying(!isPlaying);
                }}
                className="white-pill home-now-play"
              >
                {isPlaying ? <Pause size={16} fill="#0a0a0f" /> : <Play size={16} fill="#0a0a0f" />}
                {isPlaying ? tr("Pause") : tr("Play Now")}
              </button>

              <button
                onClick={() => usePlayerStore.getState().toggleFavorite(currentTrack)}
                className={`btn-glass home-now-love ${liked ? "btn-glass-active home-now-loved" : ""}`}
              >
                <Heart size={16} fill={liked ? "#ff6b9d" : "none"} />
                {liked ? tr("Loved") : tr("Love")}
              </button>
              <MoreButton track={currentTrack} size={38} />
            </div>
          </div>
        </section>
      ) : (
        <section className={`home-empty ${panel}`}>
          <h2>{tr("Ready when you are")}</h2>
          <p>{tr("Pick a Quick Mix above, search any artist, or scan your local folder.")}</p>
          <div className="home-empty-actions">
            <button onClick={() => go("search")} className="white-pill">
              {tr("Go to Search")}
            </button>
            <button onClick={() => go("library")} className="btn-glass">
              {tr("Open Local Library")}
            </button>
          </div>
        </section>
      )}

      {queued > 0 && (
        <section className="home-queue">
          <h3>{tr("Your Queue ({n})", { n: queued })}</h3>
          <QueueGrid />
        </section>
      )}
    </>
  );
}
