import { useState } from "react";
import { DownloadCloud, Loader2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { pushToast } from "../utils/toast";

/** Bring a YouTube / YouTube Music playlist over by pasting its link. */
export function ImportPlaylist() {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function handleImport(e: React.SyntheticEvent) {
    e.preventDefault();
    const url = link.trim();
    if (!url || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/import/playlist?url=${encodeURIComponent(url)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || "Import failed.");
      const tracks: Track[] = data.tracks ?? [];
      if (!tracks.length) throw new Error("That playlist has no playable songs.");
      usePlayerStore.getState().createPlaylistWithTracks(data.name, tracks);
      setLink("");
      setMessage({
        text: `Imported "${data.name}" with ${tracks.length} songs. Find it under Playlists.`,
        error: false,
      });
      pushToast("Playlist imported", "success");
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "Import failed.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontWeight: 700 }}>
        <DownloadCloud size={18} />
        Import a YouTube Music Playlist
      </div>
      <form onSubmit={handleImport} style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <input
          value={link}
          onChange={(e) => setLink(e.target.value)}
          aria-label="Playlist link"
          placeholder="https://music.youtube.com/playlist?list=..."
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
          Import
        </button>
      </form>
      {message && (
        <div
          role="status"
          style={{ marginTop: "10px", fontSize: "0.82rem", color: message.error ? "#ff9aab" : "#6ee7b7" }}
        >
          {message.text}
        </div>
      )}
    </section>
  );
}
