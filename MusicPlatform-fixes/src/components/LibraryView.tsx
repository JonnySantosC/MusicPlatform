import { useState } from "react";
import {
  FolderOpen,
  Play,
  RefreshCw,
  Loader2,
  Volume2,
  Smartphone,
  Download,
  Upload,
  CheckCircle2,
  ListPlus,
} from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";

export function LibraryView() {
  const {
    tracks,
    playCounts,
    localFolder,
    normalizeAudio,
    crossfadeSeconds,
    setLocalFolder,
    addLocalTracks,
    playTrackNow,
    addToQueue,
    toggleNormalizeAudio,
    setCrossfadeSeconds,
    exportData,
    importData,
  } = usePlayerStore();

  const [scanLoading, setScanLoading] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  // Hostname never changes at runtime; compute once instead of syncing via an effect.
  const [lanUrl] = useState(() =>
    typeof window !== "undefined"
      ? `http://${window.location.hostname}:5173`
      : "http://localhost:5173"
  );

  async function handleScanFolder() {
    const dir = localFolder.trim();
    if (!dir) return;
    setScanLoading(true);
    setScanMessage(null);
    try {
      const res = await fetch(`/api/local/scan?dir=${encodeURIComponent(dir)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scan failed");
      const found: Track[] = data.tracks || [];
      addLocalTracks(found);
      setScanMessage(`Added ${found.length} local tracks from folder.`);
    } catch (err) {
      setScanMessage(`Error: ${String(err)}`);
    } finally {
      setScanLoading(false);
    }
  }

  function handleExportBackup() {
    const json = exportData();
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `aura-music-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg("Backup exported.");
  }

  function handleImportBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importData(String(reader.result || ""));
      setBackupMsg(ok ? "Backup imported successfully." : "Invalid backup JSON.");
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  const localTracks = tracks.filter((t) => t.source === "local");
  const topPlayed = Object.entries(playCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 10);

  return (
    <div style={{ maxWidth: "1000px", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div>
        <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)", marginBottom: "6px" }}>
          Your Library
        </h1>
        <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
          Scan local lossless files, view listening stats, and backup your data. Liked Music, Playlists, and Downloads live in the sidebar.
        </p>
      </div>

      {/* Audio Engine & Backup */}
      <section
        className="glass-panel"
        style={{
          padding: "18px",
          borderRadius: "18px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
          <Volume2 size={18} />
          "Audio Engine, Dual-Deck Crossfade & Backup"
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
          <button
            onClick={toggleNormalizeAudio}
            style={{
              ...pillBtn,
              background: normalizeAudio
                ? "rgba(110,231,183,0.25)"
                : "rgba(255,255,255,0.08)",
              borderColor: normalizeAudio
                ? "rgba(110,231,183,0.8)"
                : "rgba(255,255,255,0.2)",
            }}
          >
            <CheckCircle2 size={14} />
            Normalization: {normalizeAudio ? "ON" : "OFF"}
          </button>

          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "0.84rem" }}>
            End-of-Track Fade: Crossfade: {crossfadeSeconds.toFixed(0)}s
            <input
              type="range"
              min={0}
              max={10}
              step={1}
              value={crossfadeSeconds}
              onChange={(e) => setCrossfadeSeconds(Number(e.target.value))}
              style={{ width: "110px" }}
            />
          </label>

          <button onClick={handleExportBackup} style={pillBtn}>
            <Download size={14} /> Export Backup
          </button>

          <label style={{ ...pillBtn, position: "relative", overflow: "hidden" }}>
            <Upload size={14} /> Import Backup
            <input
              type="file"
              accept="application/json"
              onChange={handleImportBackupFile}
              style={{
                position: "absolute",
                inset: 0,
                opacity: 0,
                cursor: "pointer",
              }}
            />
          </label>
        </div>

        {backupMsg && (
          <div style={{ fontSize: "0.8rem", color: "#6ee7b7" }}>{backupMsg}</div>
        )}

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "0.8rem",
            opacity: 0.78,
            flexWrap: "wrap",
          }}
        >
          <Smartphone size={15} />
          Phone on same Wi-Fi: open{" "}
          <code style={{ background: "rgba(0,0,0,0.45)", padding: "2px 8px", borderRadius: "6px" }}>
            {lanUrl}
          </code>
        </div>
      </section>

      {/* Local Folder Importer */}
      <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontWeight: 700 }}>
          <FolderOpen size={18} />
          Local Music Folder (MP3 / FLAC / M4A / WAV)
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            value={localFolder}
            onChange={(e) => setLocalFolder(e.target.value)}
            placeholder="e.g. C:\Users\crypt\Music"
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
            onClick={handleScanFolder}
            disabled={scanLoading}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "0 16px",
              borderRadius: "12px",
              border: "none",
              background: "#ffffff",
              color: "#0a0a0f",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            {scanLoading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
            Scan Folder
          </button>
        </div>
        {scanMessage && (
          <div style={{ marginTop: "10px", fontSize: "0.82rem", color: "#6ee7b7" }}>
            {scanMessage}
          </div>
        )}
        {localTracks.length > 0 && (
          <div style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "6px" }}>
            <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>
              Indexed local tracks: {localTracks.length}
            </div>
            {localTracks.slice(0, 8).map((t) => (
              <div
                key={t.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "10px",
                  padding: "6px 10px",
                  borderRadius: "10px",
                  background: "rgba(0,0,0,0.28)",
                }}
              >
                <img src={t.coverUrl} alt="" style={{ width: 32, height: 32, borderRadius: 6, objectFit: "cover" }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: "0.84rem", fontWeight: 600 }}>{t.title}</div>
                  <div style={{ fontSize: "0.74rem", opacity: 0.68 }}>{t.artist}</div>
                </div>
                <button
                  onClick={() => {
                    void audioEngine.unlock();
                    playTrackNow(t);
                  }}
                  style={iconMiniBtn}
                >
                  <Play size={14} />
                </button>
                <button onClick={() => addToQueue(t)} style={iconMiniBtn}>
                  <ListPlus size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Most Played */}
      {topPlayed.length > 0 && (
        <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
          <h2 style={{ fontSize: "1.05rem", marginBottom: "12px" }}>Most Played</h2>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))",
              gap: "8px",
            }}
          >
            {topPlayed.map(([id, info], idx) => (
              <div
                key={id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "8px 12px",
                  borderRadius: "10px",
                  background: "rgba(0,0,0,0.28)",
                  fontSize: "0.82rem",
                }}
              >
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    marginRight: "8px",
                  }}
                >
                  {idx + 1}. {info.title} — {info.artist}
                </span>
                <span style={{ opacity: 0.72, flexShrink: 0 }}>{info.count}x</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

const iconMiniBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.18)",
  color: "white",
  width: "30px",
  height: "30px",
  borderRadius: "8px",
  display: "grid",
  placeItems: "center",
  cursor: "pointer",
  flexShrink: 0,
};

const pillBtn: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "7px 12px",
  borderRadius: "999px",
  border: "1px solid rgba(255,255,255,0.2)",
  color: "white",
  fontSize: "0.78rem",
  fontWeight: 600,
  cursor: "pointer",
  background: "rgba(255,255,255,0.08)",
};