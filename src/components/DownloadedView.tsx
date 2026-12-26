import { useEffect, useMemo, useState, useDeferredValue, useRef } from "react";
import {
  HardDrive,
  Trash2,
  RefreshCw,
  Loader2,
  CheckCircle2,
  Play,
  Shuffle,
  HardDriveDownload,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { knownTracks, youtubeTrack } from "../store/library";
import { audioEngine } from "../audio/audioEngine";
import { removeOffline } from "../offline";
import { isChapter, isEpisode, isSpoken } from "../spoken";
import { arrange, ROWS } from "../utils/list";
import { MoreRows } from "./MoreRows";
import { readRegistry } from "../profiles";
import { pushToast } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";
import { TrackRow } from "./TrackRow";
import { formatSize } from "../utils/size";
import { deleteAllAndSay } from "../storageActions";
import { tr, trn } from "../i18n";
import { keepsPhoneCopies, usePhone } from "../phoneStore";
import { IOS } from "../platform";

interface CachedFile {
  id: string;
  fileName: string;
  size: number;
  modified: number;
}


export function DownloadedView() {
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const toggleOfflineOnly = usePlayerStore((s) => s.toggleOfflineOnly);
  const autoOfflineLikes = usePlayerStore((s) => s.autoOfflineLikes);
  const toggleAutoOfflineLikes = usePlayerStore((s) => s.toggleAutoOfflineLikes);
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
  const phone = usePhone();
  const [query, setQuery] = useState("");
  const [files, setFiles] = useState<CachedFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  /** Which request is the newest: an older answer arriving late is ignored. */
  const asked = useRef(0);
  async function loadList() {
    // A device with its own copies lists those, whatever the computer has.
    if (keepsPhoneCopies()) {
      setLoading(false);
      return;
    }
    const mine = ++asked.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/offline/list");
      if (!res.ok) throw new Error(tr("list failed"));
      const data = await res.json();
      if (mine === asked.current) setFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      if (mine !== asked.current) return;
      setFiles([]);
      setError(tr("Could not load offline downloads."));
    } finally {
      if (mine === asked.current) setLoading(false);
    }
  }

  // Reload when a download finishes elsewhere (e.g. auto-download).
  const downloadCount = Object.keys(library.offlineTracks).length;
  // Songs saved one after another (a kept playlist) ask for the list once.
  useEffect(() => {
    const id = window.setTimeout(() => void loadList(), asked.current ? 500 : 0);
    return () => window.clearTimeout(id);
  }, [downloadCount]);

  const rows = useMemo(() => {
    const known = knownTracks(library);
    // With several users, each sees what they downloaded themselves.
    const shared = readRegistry().list.length > 1;
    const mine = keepsPhoneCopies()
      ? Object.keys(library.offlineTracks).map((id, i) => ({ id, fileName: id, size: phone.songs.get(id) ?? 0, modified: i }))
      : shared ? files.filter((file) => library.offlineTracks[file.id]) : files;
    const all = mine.map((file) => ({
      file,
      track: {
        ...(known.get(file.id) ?? youtubeTrack(file.id)),
        cached: true,
      } as Track,
    }));
    const byBook = new Intl.Collator(undefined, { numeric: true });
    return [
      ...all.filter((r) => !isSpoken(r.track)),
      ...all
        .filter((r) => isSpoken(r.track))
        .sort((a, b) => byBook.compare(a.track.artist, b.track.artist) || byBook.compare(a.track.title, b.track.title)),
    ];
  }, [files, library, phone.songs]);

  async function handleDelete(id: string) {
    if (await removeOffline(id)) {
      pushToast(tr("Removed offline download"), "info");
      await loadList();
    } else {
      pushToast(tr("Could not delete offline file."), "warn");
    }
  }

  const [deleting, setDeleting] = useState(false);
  async function handleDeleteAll() {
    setDeleting(true);
    await deleteAllAndSay();
    await loadList();
    setDeleting(false);
  }

  // What is on screen is also what plays.
  const typed = useDeferredValue(query);
  const [order, setOrder] = useState<"saved" | "title" | "artist" | "size">("saved");
  // Only this many are drawn at once; all of them still play.
  const [limit, setLimit] = useState(ROWS);
  // Books and podcasts stay together at the end, in order.
  const shown = useMemo(() => {
    const found = typed.trim() ? rows.filter((r) => arrange([r.track], typed, "custom").length) : rows;
    return [
      ...found
        .filter((r) => !isSpoken(r.track))
        .sort((a, b) =>
          order === "saved" ? (b.file.modified ?? 0) - (a.file.modified ?? 0)
          : order === "size" ? b.file.size - a.file.size
          : a.track[order].localeCompare(b.track[order])
        ),
      ...found.filter((r) => isSpoken(r.track)),
    ];
  }, [rows, typed, order]);
  const songs = shown.map((r) => r.track).filter((t) => !isSpoken(t));
  const chapters = rows.filter((r) => isChapter(r.track)).length;
  const episodes = rows.filter((r) => isEpisode(r.track)).length;
  const songCount = rows.length - chapters - episodes;

  /** A chapter plays on through its book, an episode through its show; songs play among songs. */
  function playRow(track: Track) {
    const list = isSpoken(track)
      ? rows.map((r) => r.track).filter((t) => isSpoken(t) && t.artist === track.artist)
      : songs;
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, list.findIndex((t) => t.id === track.id));
  }

  function playAll(shuffle: boolean) {
    const all = songs.length ? songs : shown.map((r) => r.track);
    const list = shuffle && songs.length ? shuffleForPlay(all) : all;
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, 0);
  }

  const totalBytes = rows.reduce((acc, r) => acc + r.file.size, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "12px",
        }}
      >
        <div>
          <h1
            style={{
              fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)",
              marginBottom: "6px",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
          >
            <HardDrive size={26} />
            {tr("Downloaded Offline")}
          </h1>
          <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
            {tr("{what} ({size}) ready to play without internet.", {
              what: [trn(songCount, "{n} song", "{n} songs"), chapters ? trn(chapters, "{n} chapter", "{n} chapters") : "", episodes ? trn(episodes, "{n} episode", "{n} episodes") : ""].filter(Boolean).join(tr(" and ")),
              size: formatSize(totalBytes),
            })}
          </p>
          {keepsPhoneCopies() ? (
            <p role="status" style={{ opacity: 0.9, fontSize: "0.85rem", marginTop: "4px" }}>
              {phone.copying
                ? tr("Copying to this device: {done} of {total}. Keep the app open.", phone.copying)
                : tr("On this device: {done} of {total}. These play with the computer off.", {
                    done: rows.filter((r) => phone.songs.has(r.file.id)).length,
                    total: rows.length,
                  })}
            </p>
          ) : (
            IOS && (
              <p style={{ opacity: 0.9, fontSize: "0.85rem", marginTop: "4px" }}>
                {tr("These are saved on the computer. To keep them on this iPhone or iPad, open the https link shown on the computer under Library.")}
              </p>
            )
          )}
        </div>

        <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
          <button
            onClick={toggleAutoOfflineLikes}
            aria-pressed={autoOfflineLikes}
            className={`btn-glass ${autoOfflineLikes ? "btn-glass-active" : ""}`}
            style={pill}
          >
            <HardDriveDownload size={14} />
            {autoOfflineLikes ? tr("Auto-download Liked: ON") : tr("Auto-download Liked: OFF")}
          </button>
          <button
            onClick={toggleOfflineOnly}
            aria-pressed={offlineOnly}
            className={`btn-glass ${offlineOnly ? "btn-glass-active" : ""}`}
            style={pill}
          >
            <CheckCircle2 size={14} />
            {offlineOnly ? tr("Offline Only: ON") : tr("Offline Only: OFF")}
          </button>
          <button
            onClick={loadList}
            className="btn-glass"
            style={{ width: 32, height: 32, borderRadius: 9 }}
            aria-label={tr("Refresh downloads")}
          >
            {loading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
          </button>
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "12px",
            background: "rgba(255,60,80,0.2)",
            border: "1px solid rgba(255,80,100,0.4)",
            fontSize: "0.85rem",
          }}
        >
          {error}
        </div>
      )}

      {rows.length === 0 ? (
        !loading && (
          <div className="glass-panel" style={{ padding: "28px", borderRadius: "18px", opacity: 0.75 }}>
            {tr("No downloaded tracks yet. Click the Download icon on any search result or right-click a track to keep it offline.")}
          </div>
        )
      ) : (
        <>
          {rows.length > 1 && (
            <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={tr("Find in Downloads")}
                placeholder={tr("Find in Downloads...")}
                className="text-input"
                style={{ flex: 1, minWidth: "180px" }}
              />
              <select className="text-input" value={order} aria-label={tr("Sort Downloads")} onChange={(e) => setOrder(e.target.value as typeof order)}>
                <option value="saved">{tr("Recently saved")}</option>
                <option value="title">{tr("Title")}</option>
                <option value="artist">{tr("Artist")}</option>
                <option value="size">{tr("Largest first")}</option>
              </select>
            </div>
          )}
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              disabled={!shown.length}
              onClick={() => playAll(false)}
              style={{ ...pill, border: "none", background: "#fff", color: "#0a0a0f", fontWeight: 700 }}
            >
              <Play size={14} fill="#0a0a0f" /> {tr("Play All")}
            </button>
            <button disabled={!shown.length} onClick={() => playAll(true)} className="btn-glass" style={pill}>
              <Shuffle size={14} /> {tr("Shuffle")}
            </button>
            <ConfirmButton
              onConfirm={() => void handleDeleteAll()}
              confirmLabel={trn(rows.length, "Delete {n} download?", "Delete all {n} downloads?")}
              className="btn-glass"
              style={{ ...pill, marginLeft: "auto" }}
              disabled={deleting}
            >
              {deleting ? <Loader2 size={14} className="spin" /> : <Trash2 size={14} />} {tr("Delete all")}
            </ConfirmButton>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {!shown.length && <div className="glass-panel notice">{tr('No downloads match "{query}".', { query })}</div>}
            {shown.slice(0, limit).map(({ file, track }) => (
              <TrackRow
                key={file.fileName}
                track={track}
                detail={formatSize(file.size)}
                onPlay={() => playRow(track)}
              >
                <ConfirmButton
                  onConfirm={() => handleDelete(file.id)}
                  confirmLabel={tr("Delete?")}
                  className="btn-glass"
                  style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
                  aria-label={tr("Delete download of {title}", { title: track.title })}
                  title={tr("Delete download")}
                >
                  <Trash2 size={15} />
                </ConfirmButton>
              </TrackRow>
            ))}
            {shown.length > limit && <MoreRows onMore={() => setLimit((n) => n + ROWS)} />}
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
  padding: "8px 14px",
  borderRadius: "999px",
  fontSize: "0.78rem",
  fontWeight: 600,
};
