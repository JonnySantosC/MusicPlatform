import { useCallback, useMemo, useState } from "react";
import { Download, Loader2, Pencil, Play, Plus, Shuffle, Save, Trash2, Wand2 } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { smartPlaylists } from "../store/library";
import { isBlocked } from "../store/blocking";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { TrackRow } from "./TrackRow";
import { tr, trn } from "../i18n";
import { useHour } from "../useHour";
import { arrange, turned } from "../utils/list";
import { useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { useUiStore } from "../store/ui";
import { cancelDownloadMany, downloadMany, isSpoken } from "../offline";
import { describeRules, newSmartList, songsFor, type SmartList } from "../smartRules";
import { ConfirmButton } from "./ConfirmButton";
import { SmartListEditor } from "./SmartListEditor";

const SORTS = ["custom", "title", "artist", "duration"] as const;

export function SmartPlaylistsView() {
  const library = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      favorites: s.favorites,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      localTracks: s.localTracks,
      offlineTracks: s.offlineTracks,
      playCounts: s.playCounts,
      playHistory: s.playHistory,
    }))
  );
  const [openId, setOpenId] = useState("on-repeat");
  // Moves on with the hour, so a page left open over midnight is not yesterday's.
  const now = useHour().getTime();

  const blockedSongs = usePlayerStore((s) => s.blockedSongs);
  const blockedArtists = usePlayerStore((s) => s.blockedArtists);
  const allowed = useCallback((t: Track) => !isBlocked(t, { blockedSongs, blockedArtists }), [blockedSongs, blockedArtists]);
  const smartLists = usePlayerStore((s) => s.smartLists);
  /** The list being written, when the editor is open. */
  const [editing, setEditing] = useState<SmartList | null>(null);
  const countSongs = useCallback((list: SmartList) => songsFor(list, library, now, allowed).length, [library, now, allowed]);
  // The listener's own lists first, then the ones that come with the app.
  const lists = useMemo(
    () => [
      ...smartLists.map((list) => ({ id: list.id, name: list.name, description: describeRules(list), tracks: songsFor(list, library, now, allowed) })),
      ...smartPlaylists(library, now, allowed),
    ],
    [smartLists, library, now, allowed]
  );
  const active = lists.find((l) => l.id === openId) ?? lists.find((l) => l.id === "on-repeat")!;
  const own = smartLists.find((l) => l.id === active.id);
  // Each list keeps its own choice; what is on screen is what plays and is saved.
  const sort = useSorting(`smart:${active.id}`, SORTS);
  const shown = turned(arrange(active.tracks, "", sort.by), sort.reverse);
  const job = useUiStore((s) => (s.downloadJob?.key === `smart:${active.id}` ? s.downloadJob : null));
  // Radio and files already on the computer have nothing to download.
  const canKeep = shown.some((t) => t.source === "youtube" || isSpoken(t));

  const play = (list: Track[], start = 0) => {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, start);
  };

  const manage = own && (
    <>
      <button className="btn-glass" style={pill} onClick={() => setEditing(own)}>
        <Pencil size={15} /> {tr("Edit")}
      </button>
      <ConfirmButton className="btn-glass" style={pill} onConfirm={() => usePlayerStore.getState().removeSmartList(own.id)}>
        <Trash2 size={15} /> {tr("Delete")}
      </ConfirmButton>
    </>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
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
          <Wand2 size={26} /> {tr("Smart Playlists")}
        </h1>
        <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
          {tr("These update themselves from what you play and like.")}
        </p>
        <button className="btn-glass" style={{ ...pill, marginTop: "10px" }} onClick={() => setEditing(newSmartList())}>
          <Plus size={15} /> {tr("New Smart Playlist")}
        </button>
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
              {trn(list.tracks.length, "{n} song", "{n} songs")}
            </span>
          </button>
        ))}
      </div>

      {active.tracks.length === 0 ? (
        <>
          {manage && <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>{manage}</div>}
          <div className="glass-panel" style={{ padding: "24px", borderRadius: "18px", opacity: 0.75 }}>
            {own ? tr("No songs fit these rules yet.") : tr("Nothing here yet. Play and like a few songs and this list fills itself.")}
          </div>
        </>
      ) : (
        <>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button onClick={() => play(shown)} style={primaryPill}>
              <Play size={15} fill="#0a0a0f" /> {tr("Play")}
            </button>
            <button onClick={() => play(shuffleForPlay(shown))} className="btn-glass" style={pill}>
              <Shuffle size={15} /> {tr("Shuffle")}
            </button>
            <button
              onClick={() => {
                usePlayerStore.getState().createPlaylistWithTracks(active.name, shown);
                pushToast(tr("Saved \"{name}\" to your playlists", { name: active.name }), "success");
              }}
              className="btn-glass"
              style={pill}
            >
              <Save size={15} /> {tr("Save as Playlist")}
            </button>
            {job ? (
              <button className="btn-glass" style={pill} onClick={cancelDownloadMany}>
                <Loader2 size={15} className="spin" /> {tr("Downloading {n} of {total} · Stop", { n: job.done + 1, total: job.total })}
              </button>
            ) : (
              canKeep && (
                <button className="btn-glass" style={pill} onClick={() => void downloadMany(`smart:${active.id}`, shown)}>
                  <Download size={15} /> {tr("Download All")}
                </button>
              )
            )}
            {shown.length > 1 && (
              <SortControl
                label={tr("Sort songs")}
                sort={sort}
                options={[
                  ["custom", tr("List order")],
                  ["title", tr("Title")],
                  ["artist", tr("Artist")],
                  ["duration", tr("Length")],
                ]}
              />
            )}
            {manage}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {shown.map((track, index) => (
              <TrackRow key={track.id} track={track} onPlay={() => play(shown, index)} />
            ))}
          </div>
        </>
      )}

      {editing && (
        <SmartListEditor
          initial={editing}
          editing={smartLists.some((l) => l.id === editing.id)}
          countSongs={countSongs}
          onSave={(list) => {
            usePlayerStore.getState().saveSmartList(list);
            setOpenId(list.id);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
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
