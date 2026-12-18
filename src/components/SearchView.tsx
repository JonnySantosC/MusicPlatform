import { useState } from "react";
import { motion } from "framer-motion";
import {
  Search,
  Play,
  Loader2,
  Disc3,
  ListPlus,
  ListEnd,
  Heart,
  Download,
  Trash2,
  ListMusic,
  Globe,
  Plus,
} from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { pushToast } from "../utils/toast";

type DurationFilter = "all" | "short" | "medium" | "long" | "downloaded";

export function SearchView() {
  const [query, setQuery] = useState("");
  const [sourceMode, setSourceMode] = useState<"youtube" | "archive">("youtube");
  const [durationFilter, setDurationFilter] = useState<DurationFilter>("all");
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cachedIds, setCachedIds] = useState<Record<string, boolean>>({});
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const playTrackNow = usePlayerStore((s) => s.playTrackNow);
  const replaceQueueAndPlay = usePlayerStore((s) => s.replaceQueueAndPlay);
  const playNext = usePlayerStore((s) => s.playNext);
  const addToQueue = usePlayerStore((s) => s.addToQueue);
  const toggleFavorite = usePlayerStore((s) => s.toggleFavorite);
  const favorites = usePlayerStore((s) => s.favorites);
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);

  async function handleSearch(e: React.SyntheticEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    try {
      const endpoint =
        sourceMode === "archive"
          ? `/api/archive/search?q=${encodeURIComponent(q)}`
          : `/api/search?q=${encodeURIComponent(q)}`;
      const res = await fetch(endpoint);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Search failed");
      const list: Track[] = data.results || [];
      setResults(list);

      const flags: Record<string, boolean> = {};
      await Promise.all(
        list.map(async (t) => {
          if (t.source !== "youtube") {
            flags[t.id] = true;
            return;
          }
          try {
            const r = await fetch(`/api/cached/${t.id}`);
            const d = await r.json();
            flags[t.id] = Boolean(d.cached);
          } catch {
            flags[t.id] = false;
          }
        })
      );
      setCachedIds(flags);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleDownloadToggle(track: Track) {
    if (track.source !== "youtube") return;
    if (cachedIds[track.id]) {
      await fetch(`/api/offline/delete/${track.id}`);
      setCachedIds((p) => ({ ...p, [track.id]: false }));
      pushToast(`Removed "${track.title}" from offline`, "info");
      return;
    }
    setDownloadingId(track.id);
    try {
      const res = await fetch(`/api/offline/download/${track.id}`);
      if (res.ok) {
        setCachedIds((p) => ({ ...p, [track.id]: true }));
        pushToast(`Downloaded "${track.title}" offline`, "success");
      }
    } finally {
      setDownloadingId(null);
    }
  }

  const visibleResults = results.filter((r) => {
    const isCached = Boolean(cachedIds[r.id]) || r.source !== "youtube";
    if (offlineOnly && !isCached) return false;
    const dur = r.duration || 0;
    if (durationFilter === "short") return dur > 0 && dur < 180;
    if (durationFilter === "medium") return dur >= 180 && dur <= 600;
    if (durationFilter === "long") return dur > 600;
    if (durationFilter === "downloaded") return isCached;
    return true;
  });

  return (
    <div style={{ maxWidth: "980px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "12px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.2rem)" }}>
            Search Music
          </h1>
          <p style={{ opacity: 0.75, fontSize: "0.9rem" }}>
            Stream on-demand without saving, or click Download to keep offline.
          </p>
        </div>

        <div style={{ display: "flex", gap: "6px" }}>
          <button
            onClick={() => setSourceMode("youtube")}
            className={`btn-glass ${sourceMode === "youtube" ? "btn-glass-active" : ""}`}
            style={tabPill}
          >
            YouTube Music
          </button>
          <button
            onClick={() => setSourceMode("archive")}
            className={`btn-glass ${sourceMode === "archive" ? "btn-glass-active" : ""}`}
            style={tabPill}
          >
            <Globe size={13} /> Internet Archive
          </button>
        </div>
      </div>

      <form
        onSubmit={handleSearch}
        style={{ display: "flex", gap: "10px", marginBottom: "14px" }}
      >
        <div
          className="liquid-glass-ios"
          style={{
            flex: 1,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "0 14px",
            borderRadius: "14px",
          }}
        >
          <Search size={18} style={{ opacity: 0.75 }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              sourceMode === "archive"
                ? "Search public-domain recordings..."
                : "Search any artist, song, or album..."
            }
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: "white",
              padding: "13px 0",
              fontSize: "0.95rem",
            }}
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: "0 22px",
            borderRadius: "14px",
            border: "none",
            background: "#ffffff",
            color: "#0a0a0f",
            fontWeight: 700,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          {loading ? <Loader2 size={17} className="spin" /> : "Search"}
        </button>
      </form>

      {/* Phase 13 Smart Filters */}
      {results.length > 0 && (
        <div
          style={{
            display: "flex",
            gap: "6px",
            flexWrap: "wrap",
            marginBottom: "16px",
          }}
        >
          {[
            { id: "all", label: "All Results" },
            { id: "short", label: "< 3 min" },
            { id: "medium", label: "3–10 min" },
            { id: "long", label: "> 10 min" },
            { id: "downloaded", label: "Downloaded Only" },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setDurationFilter(f.id as DurationFilter)}
              className={`btn-glass ${
                durationFilter === f.id ? "btn-glass-active" : ""
              }`}
              style={tabPill}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "12px",
            background: "rgba(255,60,80,0.2)",
            border: "1px solid rgba(255,80,100,0.4)",
            marginBottom: "16px",
            fontSize: "0.85rem",
          }}
        >
          {error}
        </div>
      )}

      {loading && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            opacity: 0.82,
          }}
        >
          <Disc3 size={18} className="spin" />
          Searching...
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {visibleResults.map((track, index) => {
          const isFav = favorites.includes(track.id);
          const isCached = Boolean(cachedIds[track.id]);
          const mins = track.duration ? Math.floor(track.duration / 60) : 0;
          const secs = track.duration ? Math.floor(track.duration % 60) : 0;
          return (
            <motion.div
              key={track.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.02 }}
              className="glass-panel"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 14px",
                borderRadius: "14px",
                border: "1px solid rgba(255,255,255,0.12)",
              }}
            >
              <img
                src={track.coverUrl}
                alt={track.title}
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 10,
                  objectFit: "cover",
                  flexShrink: 0,
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {track.title}
                </div>
                <div style={{ opacity: 0.75, fontSize: "0.82rem" }}>
                  {track.artist} ·{" "}
                  {isCached ? "Downloaded Offline" : "Online Stream"}
                  {track.duration
                    ? ` · ${mins}:${secs.toString().padStart(2, "0")}`
                    : ""}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  flexWrap: "wrap",
                  justifyContent: "flex-end",
                }}
              >
                <button
                  onClick={() => {
                    void audioEngine.unlock();
                    playTrackNow(track);
                  }}
                  style={actionPillPrimary}
                >
                  <Play size={14} fill="#0a0a0f" /> Play
                </button>

                <button
                  onClick={() => {
                    void audioEngine.unlock();
                    replaceQueueAndPlay(
                      [track, ...visibleResults.filter((r) => r.id !== track.id)],
                      0
                    );
                  }}
                  className="btn-glass"
                  style={actionIconBtn}
                  title="Play all results starting here"
                >
                  <ListMusic size={15} />
                </button>

                <button
                  onClick={() => {
                    playNext(track);
                    pushToast("Will play next", "info");
                  }}
                  className="btn-glass"
                  style={actionIconBtn}
                  title="Play next"
                >
                  <ListEnd size={15} />
                </button>

                <button
                  onClick={() => {
                    addToQueue(track);
                    pushToast("Added to queue", "success");
                  }}
                  className="btn-glass"
                  style={actionIconBtn}
                  title="Add to queue"
                >
                  <ListPlus size={15} />
                </button>

                <button
                  onClick={() => setPickerTrack(track)}
                  className="btn-glass"
                  style={actionIconBtn}
                  title="Add to playlist"
                >
                  <Plus size={15} />
                </button>

                <button
                  onClick={() => toggleFavorite(track.id)}
                  className={`btn-glass ${isFav ? "btn-glass-active" : ""}`}
                  style={{
                    ...actionIconBtn,
                    color: isFav ? "#ff6b9d" : "#ffffff",
                  }}
                  title="Favorite"
                >
                  <Heart size={15} fill={isFav ? "#ff6b9d" : "none"} />
                </button>

                {track.source === "youtube" && (
                  <button
                    onClick={() => handleDownloadToggle(track)}
                    disabled={downloadingId === track.id}
                    className="btn-glass"
                    style={{
                      ...actionIconBtn,
                      color: isCached ? "#6ee7b7" : "#ffffff",
                    }}
                    title={
                      isCached
                        ? "Remove offline download"
                        : "Download offline"
                    }
                  >
                    {downloadingId === track.id ? (
                      <Loader2 size={15} className="spin" />
                    ) : isCached ? (
                      <Trash2 size={15} />
                    ) : (
                      <Download size={15} />
                    )}
                  </button>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {pickerTrack && (
        <PlaylistPickerModal
          track={pickerTrack}
          onClose={() => setPickerTrack(null)}
        />
      )}
    </div>
  );
}

const actionPillPrimary: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "6px 12px",
  borderRadius: "999px",
  border: "none",
  background: "#ffffff",
  color: "#0a0a0f",
  fontWeight: 700,
  fontSize: "0.78rem",
  cursor: "pointer",
};

const actionIconBtn: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 10,
  padding: 0,
  flexShrink: 0,
};

const tabPill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "7px 12px",
  borderRadius: "999px",
  fontSize: "0.78rem",
  fontWeight: 600,
};