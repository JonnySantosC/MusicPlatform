import { useMemo, useState } from "react";
import { ImageDown, Play, Save } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { recap } from "../store/library";
import { MAX_HISTORY } from "../store/sanitize";
import { drawRecap, saveCanvas } from "../utils/recapImage";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { TrackRow } from "./TrackRow";
import { ArtistLink } from "./SongActions";
import { tr, trn, locale } from "../i18n";
import { useNow } from "../useNow";

type Period = "month" | "year" | "all";

const PARTS = { morning: tr("Mornings"), afternoon: tr("Afternoons"), evening: tr("Evenings"), night: tr("Late nights") };

export function RecapView() {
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
  const [period, setPeriod] = useState<Period>("month");
  const now = useNow();

  const year = new Date(now).getFullYear();
  const since =
    period === "month" ? now - 30 * 24 * 60 * 60 * 1000 : period === "year" ? new Date(year, 0, 1).getTime() : 0;
  const label = period === "month" ? tr("Last 30 days") : period === "year" ? String(year) : tr("All time");
  const data = useMemo(() => recap(library, since), [library, since]);
  const top = data.songs.map((s) => s.track).filter((t): t is Track => Boolean(t));

  // The history keeps a fixed number of plays, so long periods can be cut short.
  const oldest = library.playHistory.at(-1)?.at;
  const trimmed = since > 0 && library.playHistory.length >= MAX_HISTORY && oldest !== undefined && oldest > since;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <div className="pill-row" role="group" aria-label={tr("Recap period")}>
        {([["month", tr("Last 30 Days")], ["year", `${year}`], ["all", tr("All Time")]] as const).map(([id, text]) => (
          <button
            key={id}
            className={`btn-glass pill ${period === id ? "btn-glass-active" : ""}`}
            aria-pressed={period === id}
            onClick={() => setPeriod(id)}
          >
            {text}
          </button>
        ))}
      </div>

      {data.plays === 0 ? (
        <div className="glass-panel notice">{tr("Nothing played in this period yet.")}</div>
      ) : (
        <>
          <div className="stat-grid">
            {[
              [tr("Minutes listened"), data.minutes.toLocaleString(locale())],
              [tr("Plays"), data.plays.toLocaleString(locale())],
              [tr("Songs"), data.songCount.toLocaleString(locale())],
              [tr("Artists"), data.artistCount.toLocaleString(locale())],
            ].map(([name, value]) => (
              <div key={name} className="glass-panel stat-tile">
                <span className="eyebrow">{name}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>

          <div className="glass-panel notice">
            {data.favouritePart && <div>{tr("{part} are when you listen most.", { part: PARTS[data.favouritePart] })}</div>}
            {data.busiest && (
              <div>
                {tr("Your biggest day: {day}, with {plays}.", {
                  day: new Date(data.busiest.day).toLocaleDateString(locale(), { month: "long", day: "numeric" }),
                  plays: trn(data.busiest.plays, "{n} play", "{n} plays"),
                })}
              </div>
            )}
            {trimmed && <div>{tr("Only your latest {n} plays are counted here.", { n: MAX_HISTORY.toLocaleString(locale()) })}</div>}
          </div>

          <div className="pill-row">
            <button
              className="pill pill-primary"
              disabled={!top.length}
              onClick={() => {
                void audioEngine.unlock();
                usePlayerStore.getState().replaceQueueAndPlay(top, 0);
              }}
            >
              <Play size={15} fill="#0a0a0f" /> {tr("Play Top Songs")}
            </button>
            <button
              className="btn-glass pill"
              disabled={!top.length}
              onClick={() => {
                usePlayerStore.getState().createPlaylistWithTracks(tr("Recap: {label}", { label }), top);
                pushToast(tr("Saved to your playlists"), "success");
              }}
            >
              <Save size={15} /> {tr("Save as Playlist")}
            </button>
            <button
              className="btn-glass pill"
              onClick={async () => {
                const canvas = drawRecap({ ...data, period: label });
                const ok = await saveCanvas(canvas, `monkey-recap-${period}.png`);
                pushToast(ok ? tr("Picture saved to your downloads") : tr("Could not make the picture."), ok ? "success" : "warn");
              }}
            >
              <ImageDown size={15} /> {tr("Save Picture")}
            </button>
          </div>

          <section>
            <h2 className="section-title">{tr("Top songs")}</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {data.songs.slice(0, 5).map((song, i) =>
                song.track ? (
                  <TrackRow
                    key={song.id}
                    track={song.track}
                    detail={trn(song.plays, "{n} play", "{n} plays")}
                    onPlay={() => {
                      void audioEngine.unlock();
                      usePlayerStore.getState().replaceQueueAndPlay(top, top.indexOf(song.track!));
                    }}
                  />
                ) : (
                  <div key={song.id} className="glass-panel song-row" style={{ cursor: "default" }}>
                    {i + 1}. {song.title} · {trn(song.plays, "{n} play", "{n} plays")}
                  </div>
                )
              )}
            </div>
          </section>

          <section>
            <h2 className="section-title">{tr("Top artists")}</h2>
            <ol className="glass-panel notice" style={{ listStylePosition: "inside" }}>
              {data.artists.map((artist) => (
                <li key={artist.name}>
                  <ArtistLink artist={artist.name} /> · {trn(artist.plays, "{n} play", "{n} plays")}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}
    </div>
  );
}
