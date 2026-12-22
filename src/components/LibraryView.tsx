import { useEffect, useState } from "react";
import { useShallow } from "zustand/react/shallow";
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
  BarChart3,
  Sparkles,
  CalendarDays,
  TrendingUp,
  Heart,
} from "lucide-react";
import { saveBlob } from "../utils/save";
import { isAndroidApp } from "../android";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { ImportPlaylist } from "./ImportPlaylist";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function LibraryView() {
  const {
    tracks,
    playCounts,
    playHistory,
    favoriteTracks,
    playlists,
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
    createPlaylistWithTracks,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      playCounts: s.playCounts,
      playHistory: s.playHistory,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      localFolder: s.localFolder,
      normalizeAudio: s.normalizeAudio,
      crossfadeSeconds: s.crossfadeSeconds,
      setLocalFolder: s.setLocalFolder,
      addLocalTracks: s.addLocalTracks,
      playTrackNow: s.playTrackNow,
      addToQueue: s.addToQueue,
      toggleNormalizeAudio: s.toggleNormalizeAudio,
      setCrossfadeSeconds: s.setCrossfadeSeconds,
      exportData: s.exportData,
      importData: s.importData,
      createPlaylistWithTracks: s.createPlaylistWithTracks,
    }))
  );

  const [scanLoading, setScanLoading] = useState(false);
  const [scanMessage, setScanMessage] = useState<string | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [mixLoading, setMixLoading] = useState(false);
  // Snapshot once per mount — impure calls are only allowed in initializers.
  const [statsNow] = useState(() => Date.now());
  const [lanUrl, setLanUrl] = useState<string | null>(null);

  // Only the server knows this computer's Wi-Fi address.
  useEffect(() => {
    fetch("/api/info")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setLanUrl(data?.lanUrl ?? null))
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
        window.auraMusicPermission = (granted) => {
          delete window.auraMusicPermission;
          if (granted) void handleScanFolder();
        };
        window.AuraAndroid!.requestMusicPermission();
      }
      if (!res.ok) throw new Error(data.error || "Scan failed");
      const found: Track[] = data.tracks || [];
      addLocalTracks(found);
      setScanMessage(
        `Added ${found.length} local tracks.` +
          (data.truncated ? " The folder has more; scan a sub-folder to add the rest." : "")
      );
    } catch (err) {
      setScanMessage(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setScanLoading(false);
    }
  }

  async function handleExportBackup() {
    const blob = new Blob([exportData()], { type: "application/json" });
    const ok = await saveBlob(`aura-music-backup-${new Date().toISOString().slice(0, 10)}.json`, blob);
    setBackupMsg(ok ? "Backup exported." : "Could not save the backup.");
  }

  function handleImportBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = importData(String(reader.result || ""));
      setBackupMsg(ok ? "Backup restored: your library is now what the file holds." : "Invalid backup JSON.");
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
      if (!res.ok || !data?.results?.length) throw new Error("mix failed");

      const name = `My Mix — ${new Date().toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })}`;
      createPlaylistWithTracks(name, data.results as Track[]);
      pushToast(`"${name}" saved to your playlists`, "success");
    } catch {
      pushToast("Could not build your mix. Try again.", "warn");
    } finally {
      setMixLoading(false);
    }
  }

  const localTracks = tracks.filter((t) => t.source === "local");

  // ---------- Listening Stats (Aura Wrapped) ----------
  const totalPlays = Object.values(playCounts).reduce(
    (acc, info) => acc + info.count,
    0
  );

  const topPlayed = Object.entries(playCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 10);

  const topArtistsMap = new Map<string, number>();
  for (const info of Object.values(playCounts)) {
    const artist = info.artist || "Unknown Artist";
    topArtistsMap.set(artist, (topArtistsMap.get(artist) ?? 0) + info.count);
  }
  const topArtists = [...topArtistsMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5);

  const playsLast7Days = playHistory.filter(
    (h) => statsNow - h.at < 7 * DAY_MS
  ).length;

  const weekBars = Array.from({ length: 7 }, (_, i) => {
    const dayStart = new Date(statsNow);
    dayStart.setHours(0, 0, 0, 0);
    const from = dayStart.getTime() - (6 - i) * DAY_MS;
    const to = from + DAY_MS;
    return {
      label: DAY_LABELS[new Date(from).getDay()],
      count: playHistory.filter((h) => h.at >= from && h.at < to).length,
    };
  });
  const weekMax = Math.max(1, ...weekBars.map((d) => d.count));
  const hasStats = totalPlays > 0;
  const maxTopCount = topPlayed.length ? topPlayed[0][1].count : 1;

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

      <ImportPlaylist />

      {/* Listening Stats — Aura Wrapped */}
      <section
        className="glass-panel"
        style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "16px" }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: "10px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
            <BarChart3 size={18} />
            Listening Stats
          </div>
          <button
            onClick={handleGenerateMyMix}
            disabled={mixLoading}
            className="btn-glass"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "7px",
              padding: "8px 14px",
              borderRadius: "999px",
              fontSize: "0.78rem",
              fontWeight: 700,
              cursor: "pointer",
            }}
            title="Generates a fresh playlist seeded from your most-played artists"
          >
            {mixLoading ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <Sparkles size={14} />
            )}
            Generate My Mix
          </button>
        </div>

        {hasStats ? (
          <>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                gap: "10px",
              }}
            >
              <StatTile icon={<TrendingUp size={16} />} label="Total Plays" value={String(totalPlays)} />
              <StatTile icon={<CalendarDays size={16} />} label="Plays — Last 7 Days" value={String(playsLast7Days)} />
              <StatTile icon={<Heart size={16} />} label="Liked Tracks" value={String(favoriteTracks.length)} />
              <StatTile icon={<ListPlus size={16} />} label="Playlists" value={String(playlists.length)} />
            </div>

            <div>
              <div style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.8, marginBottom: "8px" }}>
                This Week&apos;s Activity
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "flex-end",
                  gap: "8px",
                  height: "86px",
                  padding: "8px 10px 2px",
                  borderRadius: "12px",
                  background: "rgba(0,0,0,0.28)",
                  border: "1px solid rgba(255,255,255,0.08)",
                }}
              >
                {weekBars.map((day) => (
                  <div
                    key={day.label}
                    style={{
                      flex: 1,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                      height: "100%",
                      justifyContent: "flex-end",
                    }}
                    title={`${day.count} play${day.count === 1 ? "" : "s"}`}
                  >
                    <div
                      style={{
                        width: "68%",
                        height: `${Math.max(4, (day.count / weekMax) * 100)}%`,
                        borderRadius: "6px 6px 2px 2px",
                        background:
                          "linear-gradient(180deg, #8b5cf6 0%, #3b82f6 55%, #22d3ee 100%)",
                        minHeight: 4,
                        transition: "height 300ms ease",
                      }}
                    />
                    <span style={{ fontSize: "0.62rem", opacity: 0.6 }}>{day.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {topArtists.length > 0 && (
              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.8, marginBottom: "8px" }}>
                  Top Artists
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: "6px",
                  }}
                >
                  {topArtists.map(([artist, count], i) => (
                    <div
                      key={artist}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "8px",
                        padding: "8px 12px",
                        borderRadius: "10px",
                        background: "rgba(0,0,0,0.28)",
                        fontSize: "0.8rem",
                      }}
                    >
                      <span
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {i + 1}. {artist}
                      </span>
                      <span style={{ opacity: 0.72, flexShrink: 0 }}>
                        {count} play{count === 1 ? "" : "s"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {topPlayed.length > 0 && (
              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, opacity: 0.8, marginBottom: "8px" }}>
                  Top Tracks
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {topPlayed.slice(0, 5).map(([id, info], idx) => (
                    <div
                      key={id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "10px",
                        padding: "7px 12px",
                        borderRadius: "10px",
                        background: "rgba(0,0,0,0.28)",
                        fontSize: "0.82rem",
                      }}
                    >
                      <span style={{ width: "18px", opacity: 0.6, flexShrink: 0 }}>
                        {idx + 1}.
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div
                          style={{
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            marginBottom: "4px",
                          }}
                        >
                          {info.title} — {info.artist}
                        </div>
                        <div
                          style={{
                            height: "5px",
                            borderRadius: "999px",
                            background: "rgba(255,255,255,0.1)",
                            overflow: "hidden",
                          }}
                        >
                          <div
                            style={{
                              width: `${Math.max(6, (info.count / maxTopCount) * 100)}%`,
                              height: "100%",
                              borderRadius: "999px",
                              background:
                                "linear-gradient(90deg, #8b5cf6 0%, #3b82f6 60%, #22d3ee 100%)",
                            }}
                          />
                        </div>
                      </div>
                      <span style={{ opacity: 0.72, flexShrink: 0 }}>{info.count}x</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div style={{ opacity: 0.72, fontSize: "0.86rem" }}>
            Play some music and your stats, top artists, and weekly activity
            will appear here — plus the Generate My Mix button builds a fresh
            playlist from your taste.
          </div>
        )}
      </section>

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
          Audio Engine, Dual-Deck Crossfade &amp; Backup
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
            Dual-Deck Crossfade: {crossfadeSeconds.toFixed(0)}s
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
          {lanUrl ? "Phone on same Wi-Fi: open " : "To use your phone on the same Wi-Fi, start with "}
          <code style={{ background: "rgba(0,0,0,0.45)", padding: "2px 8px", borderRadius: "6px" }}>
            {lanUrl ?? "npm run app:lan"}
          </code>
        </div>
        )}
      </section>

      {/* Local Folder Importer */}
      <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "10px", fontWeight: 700 }}>
          <FolderOpen size={18} />
          {isAndroidApp() ? "Music on this phone" : "Local Music Folder (MP3 / FLAC / M4A / WAV)"}
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          {!isAndroidApp() && (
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
            {isAndroidApp() ? "Find Music" : "Scan Folder"}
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

      {/* Most Played (compact legacy list) */}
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

function StatTile({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div
      style={{
        padding: "12px 14px",
        borderRadius: "14px",
        background: "rgba(0,0,0,0.28)",
        border: "1px solid rgba(255,255,255,0.08)",
        display: "flex",
        flexDirection: "column",
        gap: "4px",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "0.7rem", opacity: 0.7, textTransform: "uppercase", letterSpacing: "0.06em" }}>
        {icon}
        {label}
      </div>
      <div style={{ fontSize: "1.35rem", fontWeight: 800 }}>{value}</div>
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