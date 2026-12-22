import { useMemo, useState } from "react";
import { Play, Shuffle, Save, Wand2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { smartPlaylists, type SmartPlaylist } from "../store/library";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { TrackRow } from "./TrackRow";

function shuffled(list: Track[]) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function SmartPlaylistsView() {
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
  const [openId, setOpenId] = useState<SmartPlaylist["id"]>("on-repeat");
  const [now] = useState(() => Date.now());

  const lists = useMemo(() => smartPlaylists(library, now), [library, now]);
  const active = lists.find((l) => l.id === openId) ?? lists[0];

  const play = (list: Track[], start = 0) => {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, start);
  };

  return (
    <div style={{ maxWidth: "960px", display: "flex", flexDirection: "column", gap: "18px" }}>
      <header>
        <h1
          style={{
            fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)",
            marginBottom: "6px",
            display: "flex",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <Wand2 size={26} /> Smart Playlists
        </h1>
        <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
          These update themselves from what you play and like.
        </p>
      </header>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "10px",
        }}
      >
        {lists.map((list) => (
          <button
            key={list.id}
            onClick={() => setOpenId(list.id)}
            aria-pressed={list.id === active.id}
            className={`glass-panel ${list.id === active.id ? "btn-glass-active" : ""}`}
            style={{
              textAlign: "left",
              padding: "14px",
              borderRadius: "16px",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            <span style={{ fontWeight: 800 }}>{list.name}</span>
            <span style={{ fontSize: "0.76rem", opacity: 0.72 }}>{list.description}</span>
            <span style={{ fontSize: "0.72rem", opacity: 0.6 }}>
              {list.tracks.length} song{list.tracks.length === 1 ? "" : "s"}
            </span>
          </button>
        ))}
      </div>

      {active.tracks.length === 0 ? (
        <div className="glass-panel" style={{ padding: "24px", borderRadius: "18px", opacity: 0.75 }}>
          Nothing here yet. Play and like a few songs and this list fills itself.
        </div>
      ) : (
        <>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button onClick={() => play(active.tracks)} style={primaryPill}>
              <Play size={15} fill="#0a0a0f" /> Play
            </button>
            <button onClick={() => play(shuffled(active.tracks))} className="btn-glass" style={pill}>
              <Shuffle size={15} /> Shuffle
            </button>
            <button
              onClick={() => {
                usePlayerStore.getState().createPlaylistWithTracks(active.name, active.tracks);
                pushToast(`Saved "${active.name}" to your playlists`, "success");
              }}
              className="btn-glass"
              style={pill}
            >
              <Save size={15} /> Save as Playlist
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {active.tracks.map((track, index) => (
              <TrackRow key={track.id} track={track} onPlay={() => play(active.tracks, index)} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const pill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "9px 16px",
  borderRadius: "999px",
  fontSize: "0.82rem",
  fontWeight: 600,
};

const primaryPill: React.CSSProperties = {
  ...pill,
  border: "none",
  background: "#ffffff",
  color: "#0a0a0f",
  fontWeight: 700,
};
