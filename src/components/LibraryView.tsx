import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  FolderOpen,
  Play,
  RefreshCw,
  Loader2,
  Smartphone,
  Download,
  Upload,
  ListPlus,
  Sparkles,
  TrendingUp,
  Globe,
} from "lucide-react";
import { saveBlob } from "../utils/save";
import { isAndroidApp } from "../android";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { Bookmarks } from "./Bookmarks";
import { ImportPlaylist } from "./ImportPlaylist";
import { Collection } from "./Collection";
import { useUiStore } from "../store/ui";
import { tr, trn, said, locale } from "../i18n";

export function LibraryView() {
  const {
    tracks,
    playCounts,
    favoriteTracks,
    localFolder,
    setLocalFolder,
    addLocalTracks,
    playTrackNow,
    addToQueue,
    exportData,
    importData,
    createPlaylistWithTracks,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      playCounts: s.playCounts,
      favoriteTracks: s.favoriteTracks,
      localFolder: s.localFolder,
      setLocalFolder: s.setLocalFolder,
      addLocalTracks: s.addLocalTracks,
      playTrackNow: s.playTrackNow,
      addToQueue: s.addToQueue,
      exportData: s.exportData,
      importData: s.importData,
      createPlaylistWithTracks: s.createPlaylistWithTracks,
    }))
  );

  const [scanLoading, setScanLoading] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [mixLoading, setMixLoading] = useState(false);
  const [lanUrl, setLanUrl] = useState<string | null>(null);
  const [awayUrl, setAwayUrl] = useState<string | null>(null);

  // Only the server knows this computer's Wi-Fi address.
  useEffect(() => {
    fetch("/api/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        setLanUrl(data?.lanUrl ?? null);
        setAwayUrl(data?.awayUrl ?? null);
      })
      .catch(() => {});
  }, []);

  async function handleScanFolder() {
    // The phone app looks through all the music on the phone.
    const dir = isAndroidApp() ? "device" : localFolder.trim();
    if (!dir) return;
    setScanLoading(true);
    setScanMessage(null);
    try {
      const res = await fetch(`/api/local/scan?dir=${encodeURIComponent(dir)}`);
      const data = await res.json();
      if (res.status === 403 && isAndroidApp()) {
        // Ask once, then look again if it was allowed.
        window.monkeyMusicPermission = (granted) => {
          delete window.monkeyMusicPermission;
          if (granted) void handleScanFolder();
          else setScanMessage(tr("Error: {message}", { message: said(String(data.error || tr("Scan failed"))) }));
        };
        window.MonkeyAndroid!.requestMusicPermission();
        // Nothing has gone wrong while the question is still on screen.
        return;
      }
      if (!res.ok) throw new Error(data.error || tr("Scan failed"));
      const found: Track[] = data.tracks || [];
      addLocalTracks(found);
      setScanMessage(
        trn(found.length, "Added {n} local track.", "Added {n} local tracks.") +
          (data.truncated ? " " + tr("The folder has more; scan a sub-folder to add the rest.") : "")
      );
    } catch (err) {
      setScanMessage(tr("Error: {message}", { message: said(err instanceof Error ? err.message : String(err)) }));
    } finally {
      setScanLoading(false);
    }
  }

  async function handleExportBackup() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const ok = await saveBlob(`monkey-music-backup-${new Date().toISOString().slice(0, 10)}.json`, blob);
    setBackupMsg(ok ? tr("Backup exported.") : tr("Could not save the backup."));
  }

  function handleImportBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importData(String(reader.result || ""));
      setBackupMsg(ok ? tr("Backup restored: your library is now what the file holds.") : tr("Invalid backup JSON."));
    };
    reader.readAsText(file);
    e.target.value = "";
  }

  /**
   * "My Mix" — a Discover-Weekly-style playlist generated for free from
   * your own listening data (most-played artists seed the radio endpoint).
   */
  async function handleGenerateMyMix() {
    setMixLoading(true);
    try {
      const topArtists = Object.values(playCounts)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .map((info) => info.artist);
      const favArtists = favoriteTracks.slice(0, 3).map((t) => t.artist);
      const seed =
        (topArtists.length > 0 ? topArtists : favArtists).slice(0, 3).join(" ") ||
        "chill electronic music";

      const res = await fetch(`/api/radio?seed=${encodeURIComponent(seed)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.results?.length) throw new Error(tr("mix failed"));

      const name = tr("My Mix — {date}", { date: new Date().toLocaleDateString(locale(), {
        month: "short",
        day: "numeric",
      }) });
      createPlaylistWithTracks(name, data.results as Track[]);
      pushToast(tr("\"{name}\" saved to your playlists", { name }), "success");
    } catch {
      pushToast(tr("Could not build your mix. Try again."), "warn");
    } finally {
      setMixLoading(false);
    }
  }

  const localTracks = tracks.filter((t) => t.source === "local");

  return (
    <div style={{ maxWidth: "1000px", display: "flex", flexDirection: "column", gap: "24px" }}>
      <div>
        <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)", marginBottom: "6px" }}>
          {tr("Your Library")}
        </h1>
        <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
          {tr("Import playlists, add music files and back up your data. Liked Music, Playlists and Downloads have their own pages.")}
        </p>
      </div>

      <Collection />

      <Bookmarks />

      <ImportPlaylist />

      {/* A playlist made from what you play most */}
      <section className="glass-panel library-mix">
        <div>
          <div style={{ fontWeight: 700 }}>{tr("My Mix")}</div>
          <p style={{ opacity: 0.72, fontSize: "0.84rem" }}>{tr("A new playlist built around the artists you play most.")}</p>
        </div>
        <button className="btn-glass pill" onClick={() => void handleGenerateMyMix()} disabled={mixLoading}>
          {mixLoading ? <Loader2 size={14} className="spin" /> : <Sparkles size={14} />} {tr("Generate My Mix")}
        </button>
        <button className="btn-glass pill" onClick={() => useUiStore.getState().openSound("overview")}>
          <TrendingUp size={14} /> {tr("See your stats in Your Sound")}
        </button>
      </section>

      {/* Backup */}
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
          <Download size={18} />
          {isAndroidApp() ? tr("Backup") : tr("Backup & phone access")}
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "14px", alignItems: "center" }}>
          <button onClick={handleExportBackup} style={pillBtn}>
            <Download size={14} /> {tr("Export Backup")}
          </button>

          <label style={{ ...pillBtn, position: "relative", overflow: "hidden" }}>
            <Upload size={14} /> {tr("Import Backup")}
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

        {!isAndroidApp() && (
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
          {lanUrl ? tr("Phone on same Wi-Fi: open ") : tr("To use your phone on the same Wi-Fi, start with ")}
          <code style={{ background: "rgba(0,0,0,0.45)", padding: "2px 8px", borderRadius: "6px" }}>
            {lanUrl ?? tr("npm run app:lan")}
          </code>
        </div>
        )}
        {!isAndroidApp() && (lanUrl || awayUrl) && (
          <div style={{ fontSize: "0.8rem", opacity: 0.78, display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            <Globe size={15} />
            {awayUrl ? (
              <>
                {tr("Away from home, with Tailscale on: open")}{" "}
                <code style={{ background: "rgba(0,0,0,0.45)", padding: "2px 8px", borderRadius: "6px" }}>{awayUrl}</code>
              </>
            ) : (
              tr("To reach this computer away from home, add the free Tailscale app here and on your phone, then reload.")
            )}
          </div>
        )}
      </section>

      {/* Local Folder Importer */}
      <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontWeight: 700 }}>
          <FolderOpen size={18} />
          {isAndroidApp() ? tr("Music on this phone") : tr("Local Music Folder (MP3 / FLAC / M4A / WAV)")}
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {!isAndroidApp() && (
          <input
            value={localFolder}
            onChange={(e) => setLocalFolder(e.target.value)}
            placeholder={tr("e.g. C:\\Users\\crypt\\Music")}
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
          )}
          <button
            onClick={handleScanFolder}
            disabled={scanLoading}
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
              cursor: "pointer",
            }}
          >
            {scanLoading ? <Loader2 size={15} className="spin" /> : <RefreshCw size={15} />}
            {isAndroidApp() ? tr("Find Music") : tr("Scan Folder")}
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
              {tr("Indexed local tracks: {n}", { n: localTracks.length })}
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
