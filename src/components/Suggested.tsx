// "Suggested songs" under a playlist: more like what is in it, added one at a time.
import { useEffect, useState } from "react";
import { Loader2, Plus, RefreshCw, Sparkles } from "lucide-react";
import { usePlayerStore, type Playlist, type Track } from "../store/player";
import { fetchRadio } from "../radio";
import { newToYou } from "../samples";
import { seedArtists, SHOWN } from "../suggestions";
import { onMobileData } from "../dataSaver";
import { useOnline } from "../useOnline";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { TrackRow } from "./TrackRow";
import { tr } from "../i18n";

export function Suggested({ playlist }: { playlist: Playlist }) {
  const online = useOnline();
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  // Suggestions are new songs: nothing to show without a connection.
  if (!online || offlineOnly || !seedArtists(playlist.tracks, 0).length) return null;
  return <Panel key={playlist.id} playlist={playlist} />;
}

function Panel({ playlist }: { playlist: Playlist }) {
  // On mobile data they are fetched only when asked for.
  const [wanted, setWanted] = useState(() => !onMobileData());
  const [round, setRound] = useState(0);
  const [from, setFrom] = useState(0);
  const [found, setFound] = useState<{ round: number; songs: Track[]; failed: boolean } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const blockedSongs = usePlayerStore((s) => s.blockedSongs);
  const blockedArtists = usePlayerStore((s) => s.blockedArtists);
  // Adding a song must not fetch again, only a change of who is asked about.
  const seeds = seedArtists(playlist.tracks, round).join("\n");

  useEffect(() => {
    if (!wanted) return;
    let stale = false;
    void Promise.allSettled(seeds.split("\n").map((artist) => fetchRadio(`songs like ${artist}`))).then((answers) => {
      if (stale) return;
      const songs = answers.flatMap((a) => (a.status === "fulfilled" ? a.value : []));
      setFound({ round, songs, failed: answers.every((a) => a.status === "rejected") });
    });
    return () => {
      stale = true;
    };
  }, [wanted, seeds, round, attempt]);

  const current = found?.round === round ? found : null;
  // What is in the playlist by now drops out, and the next one moves up.
  const fresh = current ? newToYou(current.songs, playlist.tracks, { blockedSongs, blockedArtists }) : [];
  const shown = fresh.slice(from, from + SHOWN);

  function refresh() {
    if (from + SHOWN < fresh.length) return setFrom(from + SHOWN);
    setFrom(0);
    setRound(round + 1);
    setAttempt((n) => n + 1);
  }

  function add(track: Track) {
    usePlayerStore.getState().addTrackToPlaylist(playlist.id, track);
    pushToast(tr("Added \"{title}\"", { title: track.title }), "success");
  }

  const play = (track: Track) => {
    void audioEngine.unlock();
    usePlayerStore.getState().playTrackNow(track);
  };

  return (
    <section className="suggested" aria-label={tr("Suggested songs")}>
      <div className="suggested-head">
        <h2 className="section-title">{tr("Suggested songs")}</h2>
        {current && (
          <button className="btn-glass pill" onClick={refresh}>
            <RefreshCw size={14} /> {tr("Refresh")}
          </button>
        )}
      </div>
      {!wanted ? (
        <button className="btn-glass pill" onClick={() => setWanted(true)}>
          <Sparkles size={14} /> {tr("Show suggestions")}
        </button>
      ) : !current ? (
        <div className="glass-panel notice" role="status" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
          <Loader2 size={16} className="spin" /> {tr("Finding songs for you...")}
        </div>
      ) : shown.length ? (
        <ul className="song-list">
          {shown.map((track) => (
            <li key={track.id}>
              <TrackRow track={track} onPlay={() => play(track)}>
                <button className="btn-glass pill" aria-label={tr("Add {title} to this playlist", { title: track.title })} onClick={() => add(track)}>
                  <Plus size={14} /> {tr("Add")}
                </button>
              </TrackRow>
            </li>
          ))}
        </ul>
      ) : (
        <div className="glass-panel notice" role="status">
          {current.failed ? tr("Nothing came back. Check your connection.") : tr("Nothing new to show.")}
        </div>
      )}
    </section>
  );
}
