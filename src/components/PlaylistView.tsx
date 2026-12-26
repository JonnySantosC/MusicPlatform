import { useEffect, useMemo, useState } from "react";
import { Reorder, useDragControls } from "framer-motion";
import {
  Plus, Download, EyeOff, FileDown, GripVertical, HardDriveDownload, ListMusic, ListPlus, Loader2, Pencil, Play,
  Share2, Shuffle, Sparkles, Trash2, X, CheckSquare,
} from "lucide-react";
import { shuffleForPlay, usePlayerStore, type Playlist, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { isBlocked } from "../store/blocking";
import { arrange, extraCopies, putBack, songScores, totalTime, type SongSort } from "../utils/list";
import { useSelection } from "../useSelection";
import { BulkBar } from "./BulkBar";
import { FolderPicker } from "./FolderPicker";
import { CoverPicker, Description } from "./PlaylistLook";
import { audioEngine } from "../audio/audioEngine";
import { pushToast, pushUndo } from "../utils/toast";
import { cancelDownloadMany, downloadMany } from "../offline";
import { onMobileData } from "../dataSaver";
import { fetchRadio } from "../radio";
import { uniqueSongs } from "../sameSong";
import { ConfirmButton } from "./ConfirmButton";
import { toCsv } from "../songList";
import { listMessage } from "../shareList";
import { saveBlob } from "../utils/save";
import { Suggested } from "./Suggested";
import { PinButton } from "./PinButton";
import { useCoverTint } from "../useCoverTint";
import { AddSongs } from "./AddSongs";
import { ArtistLink, MoreButton } from "./SongActions";
import { songMenu } from "../songMenu";
import { rowSwipe } from "../rowSwipe";
import { tr, trn } from "../i18n";
import { warmFirst } from "../warm";

/** By message on the phone; copied, or saved as a file, elsewhere. */
async function sendPlaylist(name: string, tracks: Track[]) {
  const made = listMessage(name, tracks);
  if (!made) return pushToast(tr("Only songs from YouTube can be shared."), "warn");
  const note = made.left ? " " + tr("{n} could not be included.", { n: made.left }) : "";
  if (window.MonkeyAndroid?.shareText) {
    window.MonkeyAndroid.shareText(made.message);
    if (note) pushToast(note.trim(), "info");
    return;
  }
  try {
    await navigator.clipboard.writeText(made.message);
    pushToast(tr("Copied. Send it in a message.{note}", { note }), "success");
  } catch {
    // A page opened over plain Wi-Fi may not copy: a file does the same job.
    const file = `${name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 60)}.txt`;
    const ok = await saveBlob(file, new Blob([made.message], { type: "text/plain" }));
    pushToast(ok ? tr("Saved as {file}. Send that file.{note}", { file, note }) : tr("Could not share it."), ok ? "success" : "warn");
  }
}

export function PlaylistView() {
  const playlistId = useUiStore((s) => s.playlistId);
  // Its first songs are fetched ahead, to start at once when pressed.
  useEffect(() => warmFirst(usePlayerStore.getState().playlists.find((p) => p.id === playlistId)?.tracks ?? []), [playlistId]);
  const playlist = usePlayerStore((s) => s.playlists.find((p) => p.id === playlistId));
  if (!playlist) {
    return <div className="glass-panel notice">{tr("That playlist is gone. Pick another from the list.")}</div>;
  }
  // Keyed so the filter and rename box reset when switching playlists.
  return <Contents key={playlist.id} playlist={playlist} />;
}

function Contents({ playlist }: { playlist: Playlist }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SongSort>("custom");
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [enhancing, setEnhancing] = useState(false);
  const job = useUiStore((s) => (s.downloadJob?.key === playlist.id ? s.downloadJob : null));
  const offlineTracks = usePlayerStore((s) => s.offlineTracks);
  const pick = useSelection();
  const [adding, setAdding] = useState(false);

  const tracks = playlist.tracks;
  const playCounts = usePlayerStore((s) => s.playCounts);
  const history = usePlayerStore((s) => s.playHistory);
  const view = useMemo(() => arrange(tracks, query, sort, songScores(sort, playCounts, history)), [tracks, query, sort, playCounts, history]);
  const draggable = sort === "custom" && !query.trim() && !pick.selecting;
  const chosen = view.filter((t) => pick.has(t.id));

  function removeChosen() {
    const ids = new Set(chosen.map((t) => t.id));
    usePlayerStore.getState().setPlaylistTracks(playlist.id, tracks.filter((t) => !ids.has(t.id)));
    pushUndo(trn(ids.size, "Removed {n} song", "Removed {n} songs"), () => {
      const now = usePlayerStore.getState().playlists.find((p) => p.id === playlist.id)?.tracks;
      if (now) usePlayerStore.getState().setPlaylistTracks(playlist.id, putBack(now, tracks));
    });
    pick.stop();
  }
  const downloadable = tracks.filter((t) => t.source === "youtube");
  const saved = downloadable.filter((t) => offlineTracks[t.id]).length;
  const allDownloaded = downloadable.length > 0 && saved === downloadable.length;
  const covers = useMemo(() => [...new Set(tracks.map((t) => t.coverUrl).filter(Boolean))].slice(0, 4), [tracks]);
  const tint = useCoverTint(playlist.cover ?? covers[0]);
  const length = totalTime(tracks);
  // Pattern matching over every title: only when the songs change.
  const twice = useMemo(() => extraCopies(tracks), [tracks]);

  function removeCopies() {
    const ids = new Set(twice.map((t) => t.id));
    usePlayerStore.getState().setPlaylistTracks(playlist.id, tracks.filter((t) => !ids.has(t.id)));
    pushUndo(trn(ids.size, "Removed {n} extra copy", "Removed {n} extra copies"), () => {
      const now = usePlayerStore.getState().playlists.find((p) => p.id === playlist.id)?.tracks;
      if (now) usePlayerStore.getState().setPlaylistTracks(playlist.id, putBack(now, tracks));
    });
  }

  const play = (list: Track[], start = 0) => {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, start);
    usePlayerStore.getState().rememberPlace({ type: "playlist", id: playlist.id, name: playlist.name });
  };

  function saveName() {
    usePlayerStore.getState().renamePlaylist(playlist.id, draft.slice(0, 80));
    setRenaming(false);
  }

  function remove() {
    const store = usePlayerStore.getState();
    const index = store.playlists.findIndex((p) => p.id === playlist.id);
    store.deletePlaylist(playlist.id);
    useUiStore.getState().go("home");
    pushUndo(tr("Deleted \"{name}\"", { name: playlist.name }), () => {
      usePlayerStore.getState().restorePlaylist(playlist, index);
      useUiStore.getState().openPlaylist(playlist.id);
    });
  }

  /** Spotify's "Enhance": adds a few songs that fit what is already here. */
  async function enhance() {
    setEnhancing(true);
    try {
      const seed = tracks.length
        ? tracks.slice(-3).map((t) => `${t.title} ${t.artist}`).join(" ")
        : "chill mix";
      const incoming = await fetchRadio(seed);
      const state = usePlayerStore.getState();
      const now = state.playlists.find((p) => p.id === playlist.id)?.tracks ?? [];
      const additions = uniqueSongs(incoming, now)
        .filter((t) => !isBlocked(t, state))
        .slice(0, 6);
      if (!additions.length) {
        pushToast(tr("No fresh recommendations found. Add a few more songs first."), "warn");
        return;
      }
      state.setPlaylistTracks(playlist.id, [...now, ...additions]);
      const added = new Set(additions.map((t) => t.id));
      pushUndo(tr("Added {n} songs to \"{name}\"", { n: additions.length, name: playlist.name }), () => {
        const later = usePlayerStore.getState().playlists.find((p) => p.id === playlist.id)?.tracks;
        if (later) usePlayerStore.getState().setPlaylistTracks(playlist.id, later.filter((t) => !added.has(t.id)));
      });
    } catch {
      pushToast(tr("Could not enhance this playlist. Try again."), "warn");
    } finally {
      setEnhancing(false);
    }
  }

  const row = (track: Track, index: number) => (
    <Row
      key={track.id}
      playlistId={playlist.id}
      track={track}
      number={index + 1}
      draggable={draggable}
      downloaded={Boolean(offlineTracks[track.id])}
      ticked={pick.selecting ? pick.has(track.id) : undefined}
      onPlay={() => (pick.selecting ? pick.toggle(track.id) : play(view, index))}
      onMove={(step) => usePlayerStore.getState().reorderPlaylistTracks(playlist.id, index, index + step)}
    />
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <header {...tint}>
        <div className="cover-slot">
          <div className={`cover-collage ${!playlist.cover && covers.length === 4 ? "cover-collage-4" : ""}`}>
            {playlist.cover ? (
              <img src={playlist.cover} alt={tr("Playlist picture")} />
            ) : covers.length === 4 ? (
              covers.map((src) => <img key={src} src={src} alt="" />)
            ) : covers.length ? (
              <img src={covers[0]} alt="" />
            ) : (
              <ListMusic size={36} />
            )}
          </div>
          <CoverPicker playlist={playlist} />
        </div>
        <div style={{ flex: 1, minWidth: "220px" }}>
          <div className="eyebrow">{tr("Playlist")}</div>
          {renaming ? (
            <input
              autoFocus
              value={draft}
              maxLength={80}
              aria-label={tr("Playlist name")}
              className="text-input"
              style={{ fontSize: "1.4rem", fontWeight: 800, width: "100%" }}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={saveName}
              onKeyDown={(e) => {
                if (e.key === "Enter") saveName();
                if (e.key === "Escape") setRenaming(false);
              }}
            />
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <h1 style={{ fontSize: "clamp(1.5rem, 2.2vw, 2.3rem)" }}>{playlist.name}</h1>
              <button
                className="btn-glass"
                aria-label={tr("Rename playlist")}
                title={tr("Rename")}
                style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0 }}
                onClick={() => {
                  setDraft(playlist.name);
                  setRenaming(true);
                }}
              >
                <Pencil size={13} />
              </button>
            </div>
          )}
          <div style={{ fontSize: "0.85rem", opacity: 0.76 }}>
            {trn(tracks.length, "{n} song", "{n} songs")}
            {length ? ` · ${length}` : ""}
          </div>
          <Description key={playlist.id} playlist={playlist} />
          <FolderPicker playlist={playlist} />
        </div>
        <div className="pill-row">
          <button className="pill pill-primary" onClick={() => play(view)} disabled={!view.length}>
            <Play size={15} fill="#0a0a0f" /> {tr("Play All")}
          </button>
          <button className="btn-glass pill" onClick={() => play(shuffleForPlay(view))} disabled={!view.length}>
            <Shuffle size={15} /> {tr("Shuffle")}
          </button>
          <button
            className={`btn-glass pill ${adding ? "btn-glass-active" : ""}`}
            aria-expanded={adding}
            onClick={() => setAdding(!adding)}
          >
            <Plus size={15} /> {tr("Add Songs")}
          </button>
          <button
            className={`btn-glass pill ${pick.selecting ? "btn-glass-active" : ""}`}
            aria-pressed={pick.selecting}
            onClick={pick.selecting ? pick.stop : pick.start}
            disabled={!tracks.length}
          >
            <CheckSquare size={15} /> {pick.selecting ? tr("Done") : tr("Select")}
          </button>
          <button
            className="btn-glass pill"
            disabled={!tracks.length}
            onClick={() => {
              const store = usePlayerStore.getState();
              tracks.forEach((t) => store.addToQueue(t));
              pushToast(tr("Added to the queue"), "success");
            }}
          >
            <ListPlus size={15} /> {tr("Queue")}
          </button>
          <button
            className={`btn-glass pill ${playlist.noTaste ? "btn-glass-active" : ""}`}
            aria-pressed={Boolean(playlist.noTaste)}
            title={tr("Songs in this playlist will not shape your mixes and suggestions")}
            onClick={() => {
              usePlayerStore.getState().setPlaylistNoTaste(playlist.id, !playlist.noTaste);
              pushToast(playlist.noTaste ? tr("This playlist shapes your mixes again") : tr("Your mixes will ignore this playlist"), "info");
            }}
          >
            <EyeOff size={15} /> {playlist.noTaste ? tr("Left out of mixes") : tr("Leave out of mixes")}
          </button>
          {job ? (
            <button className="btn-glass pill btn-glass-active" onClick={cancelDownloadMany} aria-label={`${tr("Stop downloading")} ${job.done}/${job.total}`}>
              <Loader2 size={15} className="spin" /> {job.done}/{job.total}
              <X size={14} aria-hidden="true" />
            </button>
          ) : (
            <button
              className="btn-glass pill"
              disabled={!downloadable.length || allDownloaded}
              onClick={() => void downloadMany(playlist.id, tracks)}
            >
              <Download size={15} /> {allDownloaded ? tr("Downloaded") : tr("Download All")}
            </button>
          )}
          <button
            className={`btn-glass pill ${playlist.keep ? "btn-glass-active" : ""}`}
            aria-pressed={Boolean(playlist.keep)}
            title={tr("Save this playlist's songs for offline, including ones you add later")}
            onClick={() => {
              const keep = !playlist.keep;
              usePlayerStore.getState().setPlaylistKeep(playlist.id, keep);
              pushToast(
                !keep
                  ? tr("New songs will no longer download by themselves")
                  : onMobileData()
                    ? tr("Will download on Wi-Fi, and keep up as you add songs")
                    : tr("Keeping this playlist downloaded"),
                "info"
              );
            }}
          >
            <HardDriveDownload size={15} /> {tr("Keep Downloaded")}
            {playlist.keep && !allDownloaded && downloadable.length > 0 ? ` · ${saved}/${downloadable.length}` : ""}
          </button>
          <button className="btn-glass pill" onClick={() => void enhance()} disabled={enhancing}>
            {enhancing ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />}
            {enhancing ? tr("Enhancing...") : tr("Enhance")}
          </button>
          <button
            className="btn-glass pill"
            disabled={!tracks.length}
            title={tr("Save as a CSV file other apps can read")}
            onClick={async () => {
              const file = `${playlist.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").slice(0, 60)}.csv`;
              const ok = await saveBlob(file, new Blob([toCsv(tracks)], { type: "text/csv" }));
              pushToast(ok ? tr("Playlist exported") : tr("Could not export it."), ok ? "success" : "warn");
            }}
          >
            <FileDown size={15} /> {tr("Export")}
          </button>
          <button
            className="btn-glass pill"
            disabled={!tracks.length}
            title={tr("Send this playlist to another phone or computer")}
            onClick={() => void sendPlaylist(playlist.name, tracks)}
          >
            <Share2 size={15} /> {tr("Share")}
          </button>
          <PinButton pin={{ type: "playlist", id: playlist.id }} />
          <ConfirmButton
            onConfirm={remove}
            confirmLabel={tr("Delete?")}
            className="btn-glass"
            aria-label={tr("Delete playlist")}
            title={tr("Delete playlist")}
            style={{ width: 38, height: 38, borderRadius: "50%", color: "#ff8a9b" }}
          >
            <Trash2 size={16} />
          </ConfirmButton>
        </div>
      </header>

      {tracks.length > 1 && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={tr("Find in playlist")}
            placeholder={tr("Find in playlist...")}
            className="text-input"
            style={{ flex: 1, minWidth: "180px" }}
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SongSort)}
            aria-label={tr("Sort playlist")}
            className="text-input"
          >
            <option value="custom">{tr("My order")}</option>
            <option value="title">{tr("Title")}</option>
            <option value="artist">{tr("Artist")}</option>
            <option value="duration">{tr("Length")}</option>
            <option value="plays">{tr("Most played")}</option>
            <option value="recent">{tr("Recently played")}</option>
          </select>
        </div>
      )}

      {twice.length > 0 && !pick.selecting && (
        <div className="glass-panel notice twice-notice" role="status">
          <span>
            {trn(twice.length, "One song is here more than once:", "{n} songs are here more than once:")} {twice.slice(0, 3).map((t) => t.title).join(", ")}
            {twice.length > 3 ? "…" : ""}
          </span>
          <button className="btn-glass pill" onClick={removeCopies}>
            {trn(twice.length, "Remove the extra copy", "Remove the extra copies")}
          </button>
        </div>
      )}

      {pick.selecting && (
        <BulkBar
          chosen={chosen}
          total={view.length}
          withQueue
          onAll={(all) => pick.setMany(view.map((t) => t.id), all)}
          onRemove={removeChosen}
        />
      )}

      {adding && <AddSongs playlist={playlist} />}

      {tracks.length === 0 ? (
        <div className="glass-panel notice">
          {tr("This playlist is empty. Tap")} <b>{tr("Add Songs")}</b>{tr(", or open any song's menu and choose")} <b>{tr("Add to Playlist")}</b>.
        </div>
      ) : view.length === 0 ? (
        <div className="glass-panel notice">{tr('No songs match "{query}".', { query })}</div>
      ) : draggable ? (
        <Reorder.Group
          axis="y"
          values={tracks}
          onReorder={(next) => usePlayerStore.getState().setPlaylistTracks(playlist.id, next)}
          style={{ display: "flex", flexDirection: "column", gap: "8px", listStyle: "none", padding: 0 }}
        >
          {view.map(row)}
        </Reorder.Group>
      ) : (
        <ul style={{ display: "flex", flexDirection: "column", gap: "8px", listStyle: "none", padding: 0 }}>
          {view.map(row)}
        </ul>
      )}

      {!pick.selecting && !query && <Suggested playlist={playlist} />}
    </div>
  );
}

function Row({
  playlistId, track, number, draggable, downloaded, ticked, onPlay, onMove,
}: {
  playlistId: string;
  track: Track;
  number: number;
  draggable: boolean;
  downloaded: boolean;
  /** Set while choosing several songs. */
  ticked?: boolean;
  onPlay: () => void;
  onMove: (step: number) => void;
}) {
  const drag = useDragControls();
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id === track.id);
  const blocked = usePlayerStore((s) => isBlocked(track, s));

  const content = (
    <div
      className={`glass-panel song-row ${playing ? "song-row-playing" : ""}`}
      style={{ opacity: blocked ? 0.45 : 1 }}
      onClick={onPlay}
      {...songMenu(track, { playlistId })}
      {...rowSwipe(track, ticked !== undefined)}
    >
      {ticked !== undefined ? (
        <input
          type="checkbox"
          className="row-number"
          checked={ticked}
          aria-label={tr("Select {title}", { title: track.title })}
          onClick={(e) => e.stopPropagation()}
          onChange={onPlay}
        />
      ) : draggable ? (
        <button
          className="drag-handle"
          aria-label={tr("Move {title}. Use the up and down arrows.", { title: track.title })}
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => drag.start(e)}
          onKeyDown={(e) => {
            if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
            e.preventDefault();
            e.stopPropagation();
            onMove(e.key === "ArrowUp" ? -1 : 1);
          }}
        >
          <GripVertical size={15} />
        </button>
      ) : (
        <span className="row-number">{number}</span>
      )}
      <img src={track.coverUrl} alt="" loading="lazy" className="row-cover" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          className="ellipsis"
          style={{ fontWeight: 700 }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key !== "Enter" && e.key !== " ") return;
            e.preventDefault();
            e.stopPropagation();
            onPlay();
          }}
        >
          {track.title}
        </div>
        <div className="ellipsis" style={{ fontSize: "0.8rem", opacity: 0.74 }}>
          <ArtistLink artist={track.artist} />
          {downloaded ? tr(" · Downloaded") : ""}
        </div>
      </div>
      {track.duration ? (
        <span className="row-time">
          {Math.floor(track.duration / 60)}:{String(Math.floor(track.duration % 60)).padStart(2, "0")}
        </span>
      ) : null}
      <MoreButton track={track} playlistId={playlistId} />
    </div>
  );

  return draggable ? (
    <Reorder.Item value={track} dragListener={false} dragControls={drag}>
      {content}
    </Reorder.Item>
  ) : (
    <li>{content}</li>
  );
}
