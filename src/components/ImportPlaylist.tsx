import { useState } from "react";
import { DownloadCloud, Loader2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { LIST_PREFIX, readList } from "../shareList";
import { pushToast } from "../utils/toast";
import { MAX_IMPORT, MAX_PLAYLIST_IMPORT, parseSongList } from "../songList";
import { matchSongs } from "../match";
import { fetchWithin } from "../utils/apiFetch";
import { tr, trn, said } from "../i18n";

/** Bring a playlist over: a YouTube link, a shared Monkey Music message, or a file. */
export function ImportPlaylist() {
  // A playlist shared into the phone app arrives here, ready to be added.
  const shared = useUiStore((s) => s.sharedList);
  const [link, setLink] = useState(() => useUiStore.getState().sharedList ?? "");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [matching, setMatching] = useState("");
  const [seen, setSeen] = useState(shared);
  if (shared !== seen) {
    setSeen(shared);
    if (shared) setLink(shared);
  }

  /** Adds the playlist a message holds. False when it holds none. */
  function addShared(text: string): boolean {
    if (!text.includes(LIST_PREFIX)) return false;
    const list = readList(text);
    if (!list) {
      setMessage({ text: tr("That is not a whole playlist code. Copy the full message and try again."), error: true });
      return true;
    }
    usePlayerStore.getState().createPlaylistWithTracks(list.name, list.tracks);
    useUiStore.getState().setSharedList(null);
    setLink("");
    setMessage({ text: trn(list.tracks.length, "Added \"{name}\" with {n} song. Find it under Playlists.", "Added \"{name}\" with {n} songs. Find it under Playlists.", { name: list.name }), error: false });
    pushToast(tr("Playlist imported"), "success");
    return true;
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || busy) return;
    setMessage(null);
    const contents = await file.text();
    if (addShared(contents)) return;
    const listed = parseSongList(contents, Infinity);
    const songs = listed.slice(0, MAX_IMPORT);
    if (!songs.length) {
      setMessage({ text: tr("No songs found in that file."), error: true });
      return;
    }
    setBusy(true);
    setMatching(tr("Finding songs {done}/{total}...", { done: 0, total: songs.length }));
    const tracks = await matchSongs(songs, (done) => setMatching(tr("Finding songs {done}/{total}...", { done, total: songs.length })));
    setBusy(false);
    setMatching("");
    if (!tracks.length) {
      setMessage({ text: tr("None of those songs could be found. Check your connection."), error: true });
      return;
    }
    const name = file.name.replace(/\.[^.]+$/, "").replace(/_/g, " ").slice(0, 80) || tr("Imported playlist");
    usePlayerStore.getState().createPlaylistWithTracks(name, tracks);
    const rest = listed.length - songs.length;
    const note = rest > 0 ? " " + tr("The file lists {n}; only the first {max} are taken.", { n: listed.length, max: MAX_IMPORT }) : "";
    setMessage({ text: tr("Imported \"{name}\" with {n} of {total} songs.", { name, n: tracks.length, total: songs.length }) + note, error: false });
  }

  async function handleImport(e: React.SyntheticEvent) {
    e.preventDefault();
    const url = link.trim();
    if (!url || busy || addShared(url)) return;
    setBusy(true);
    setMessage(null);
    try {
      // A long playlist can take a minute and a half to read.
      const res = await fetchWithin(150_000, `/api/import/playlist?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || tr("Import failed."));
      const tracks: Track[] = data.tracks ?? [];
      if (!tracks.length) throw new Error(tr("That playlist has no playable songs."));
      usePlayerStore.getState().createPlaylistWithTracks(data.name, tracks);
      setLink("");
      setMessage({
        text:
          trn(tracks.length, "Imported \"{name}\" with {n} song. Find it under Playlists.", "Imported \"{name}\" with {n} songs. Find it under Playlists.", { name: data.name }) +
          (data.more ? " " + tr("The playlist is longer; only the first {max} are taken.", { max: MAX_PLAYLIST_IMPORT }) : ""),
        error: false,
      });
      pushToast(tr("Playlist imported"), "success");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : tr("Import failed."), error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontWeight: 700 }}>
        <DownloadCloud size={18} />
        {tr("Import a playlist")}
      </div>
      <form onSubmit={handleImport} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          aria-label={tr("Playlist link")}
          placeholder={tr("A YouTube playlist link, or a shared Monkey Music message")}
          style={{
            flex: 1,
            minWidth: "220px",
            padding: "10px 14px",
            borderRadius: "12px",
            border: "1px solid rgba(255,255,255,0.18)",
            background: "rgba(0,0,0,0.35)",
            color: "white",
          }}
        />
        <button
          type="submit"
          disabled={busy || !link.trim()}
          style={{
            display: "flex",
            alignItems: "center",
            gap: "6px",
            padding: "0 16px",
            minHeight: "40px",
            borderRadius: "12px",
            border: "none",
            background: "#ffffff",
            color: "#0a0a0f",
            fontWeight: 700,
          }}
        >
          {busy && <Loader2 size={15} className="spin" />}
          {tr("Import")}
        </button>
      </form>
      <div style={{ marginTop: "12px", display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap", fontSize: "0.82rem" }}>
        <label className="btn-glass pill" style={{ position: "relative", overflow: "hidden" }}>
          {tr("From a file")}
          <input
            type="file"
            accept=".csv,.txt,.m3u,.m3u8,text/csv,text/plain"
            aria-label={tr("Import songs from a file")}
            onChange={(e) => void handleFile(e)}
            disabled={busy}
            style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }}
          />
        </label>
        <span style={{ opacity: 0.7 }}>
          {tr("Spotify (CSV from")} <a href="https://exportify.app" target="_blank" rel="noreferrer" style={{ color: "#c4b5fd" }}>exportify.app</a>{tr("), M3U, or lines of \"Artist - Title\".")}
        </span>
      </div>
      {matching && <div role="status" style={{ marginTop: "10px", fontSize: "0.82rem" }}>{matching}</div>}
      {message && (
        <div
          role="status"
          style={{ marginTop: "10px", fontSize: "0.82rem", color: message.error ? "#ff9aab" : "#6ee7b7" }}
        >
          {said(message.text)}
        </div>
      )}
    </section>
  );
}
