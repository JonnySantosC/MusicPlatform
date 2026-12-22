import { useEffect } from "react";
import { motion } from "framer-motion";
import {
  Play, ListEnd, ListPlus, Plus, Heart, Download, Trash2, X, Radio,
} from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { useShallow } from "zustand/react/shallow";
import { downloadOffline, removeOffline } from "../offline";

interface Props {
  track: Track;
  x: number;
  y: number;
  onClose: () => void;
  onAddToPlaylist: (track: Track) => void;
  onRemove?: () => void;
}

export function TrackContextMenu({
  track, x, y, onClose, onAddToPlaylist, onRemove,
}: Props) {
  const { favorites, toggleFavorite, playTrackNow, playNext, addToQueue } =
    usePlayerStore(
      useShallow((s) => ({
        favorites: s.favorites,
        toggleFavorite: s.toggleFavorite,
        playTrackNow: s.playTrackNow,
        playNext: s.playNext,
        addToQueue: s.addToQueue,
      }))
    );
  const isDownloaded = usePlayerStore((s) => Boolean(s.offlineTracks[track.id]));

  async function handleToggleOffline() {
    if (isDownloaded) {
      const ok = await removeOffline(track.id);
      pushToast(ok ? "Removed from offline" : "Could not remove it.", ok ? "info" : "warn");
      return;
    }
    pushToast("Downloading...", "info");
    const ok = await downloadOffline(track);
    pushToast(
      ok ? `Downloaded "${track.title}" offline` : "Download failed. Try again.",
      ok ? "success" : "warn"
    );
  }

  const isFav = favorites.includes(track.id);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    const onDown = () => onClose();
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [onClose]);

  const left = Math.min(x, window.innerWidth - 240);
  const top = Math.min(y, window.innerHeight - 320);

  function handleStartRadio() {
    const seed = `${track.title} ${track.artist}`.trim();
    pushToast("Building your radio mix...", "info");
    fetch(`/api/radio?seed=${encodeURIComponent(seed)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("radio failed"))))
      .then((data) => {
        if (data?.results?.length) {
          usePlayerStore.getState().replaceQueueAndPlay(data.results as Track[], 0);
          pushToast(`Radio mix from "${track.title}" started`, "success");
        } else {
          pushToast("No radio results found. Try another track.", "warn");
        }
      })
      .catch(() => pushToast("Could not start radio mix. Try again.", "warn"));
  }

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      onPointerDown={(e) => e.stopPropagation()}
      className="glass-panel"
      style={{
        position: "fixed", left, top, zIndex: 80, width: "216px",
        borderRadius: "14px", padding: "6px",
        display: "flex", flexDirection: "column", gap: "2px",
        boxShadow: "0 14px 40px rgba(0,0,0,0.6)",
      }}
    >
      <div
        style={{
          padding: "6px 8px", fontSize: "0.74rem", opacity: 0.7,
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          marginBottom: "4px", whiteSpace: "nowrap",
          overflow: "hidden", textOverflow: "ellipsis",
        }}
      >
        {track.title}
      </div>

      <MenuItem icon={<Play size={14} />} label="Play Now" onClick={() => { void audioEngine.unlock(); playTrackNow(track); onClose(); }} />
      <MenuItem icon={<ListEnd size={14} />} label="Play Next" onClick={() => { playNext(track); onClose(); }} />
      <MenuItem icon={<ListPlus size={14} />} label="Add to Queue" onClick={() => { addToQueue(track); onClose(); }} />
      <MenuItem icon={<Radio size={14} />} label="Start Radio from Track" onClick={() => { handleStartRadio(); onClose(); }} />
      <MenuItem icon={<Plus size={14} />} label="Add to Playlist..." onClick={() => { onAddToPlaylist(track); onClose(); }} />
      <MenuItem
        icon={<Heart size={14} fill={isFav ? "#ff4d8d" : "none"} />}
        label={isFav ? "Remove Favorite" : "Favorite"}
        color={isFav ? "#ff4d8d" : undefined}
        onClick={() => { toggleFavorite(track); onClose(); }}
      />

      {track.source === "youtube" && (
        <MenuItem
          icon={<Download size={14} />}
          label={isDownloaded ? "Remove Offline" : "Download Offline"}
          onClick={() => { void handleToggleOffline(); onClose(); }}
        />
      )}

      {onRemove && (
        <MenuItem icon={<Trash2 size={14} />} label="Remove from Queue" color="#ff6b81" onClick={() => { onRemove(); onClose(); }} />
      )}

      <MenuItem icon={<X size={14} />} label="Close" onClick={onClose} />
    </motion.div>
  );
}

function MenuItem({ icon, label, onClick, color }: {
  icon: React.ReactNode; label: string; onClick: () => void; color?: string;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: "8px",
        padding: "7px 9px", borderRadius: "9px", border: "none",
        background: "transparent", color: color ?? "white",
        fontSize: "0.82rem", cursor: "pointer", textAlign: "left",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(255,255,255,0.1)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.background = "transparent"; }}
    >
      {icon}
      {label}
    </button>
  );
}