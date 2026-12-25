import { useEffect, useRef, useState } from "react";
import { useDialogFocus } from "../useDialogFocus";
import { motion } from "framer-motion";
import { X, Plus, Check, ListMusic } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { tr } from "../i18n";
import { loose } from "../libraryMatches";

interface Props {
  track: Track;
  onClose: () => void;
}

export function PlaylistPickerModal({ track, onClose }: Props) {
  const {
    playlists,
    createPlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
  } = usePlayerStore(
    useShallow((s) => ({
      playlists: s.playlists,
      createPlaylist: s.createPlaylist,
      addTrackToPlaylist: s.addTrackToPlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
    }))
  );
  const [name, setName] = useState("");
  // With many playlists, typing part of a name beats scrolling for it.
  const [find, setFind] = useState("");
  const many = playlists.length > 6;
  const shown = many && find.trim() ? playlists.filter((pl) => loose(pl.name).includes(loose(find.trim()))) : playlists;
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function handleCreateAndAdd(e: React.SyntheticEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const id = createPlaylist(clean);
    addTrackToPlaylist(id, track);
    setName("");
  }

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={tr("Add to playlist")}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 160, // over Samples and the other full-screen views
        background: "rgba(0,0,0,0.55)",
        display: "grid",
        placeItems: "center",
        padding: "16px",
      }}
    >
      <motion.div
        ref={panel}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation(); // app shortcuts stay off while the window is open
          if (e.key === "Escape") onClose();
        }}
        initial={{ opacity: 0, scale: 0.94, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="liquid-glass-ios"
        style={{
          width: "100%",
          maxWidth: "420px",
          borderRadius: "22px",
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ fontWeight: 700, fontSize: "1.05rem" }}>
            {tr("Add to Playlist")}
          </div>
          <button
            onClick={onClose}
            aria-label={tr("Close")}
            className="btn-glass"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "10px",
            borderRadius: "12px",
            background: "rgba(0,0,0,0.32)",
          }}
        >
          <img
            src={track.coverUrl}
            alt=""
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              objectFit: "cover",
              flexShrink: 0,
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: "0.9rem",
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {track.title}
            </div>
            <div style={{ fontSize: "0.78rem", opacity: 0.7 }}>
              {track.artist}
            </div>
          </div>
        </div>

        <form
          onSubmit={handleCreateAndAdd}
          style={{ display: "flex", gap: "8px" }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={tr("New playlist name...")}
            style={{
              flex: 1,
              padding: "10px 12px",
              borderRadius: "12px",
              border: "1px solid rgba(255,255,255,0.2)",
              background: "rgba(0,0,0,0.4)",
              color: "white",
              fontSize: "0.88rem",
              outline: "none",
            }}
          />
          <button
            type="submit"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "6px",
              padding: "0 14px",
              borderRadius: "12px",
              border: "none",
              background: "#ffffff",
              color: "#0a0a0f",
              fontWeight: 700,
              cursor: "pointer",
            }}
          >
            <Plus size={15} /> {tr("Create")}
          </button>
        </form>

        {many && (
          <input
            type="search"
            className="text-input"
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder={tr("Find a playlist")}
            aria-label={tr("Find a playlist")}
          />
        )}

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            maxHeight: "240px",
            overflowY: "auto",
          }}
        >
          {playlists.length === 0 ? (
            <div style={{ fontSize: "0.84rem", opacity: 0.65 }}>
              {tr("No playlists yet. Create one above to add this song.")}
            </div>
          ) : shown.length === 0 ? (
            <div style={{ fontSize: "0.84rem", opacity: 0.65 }}>{tr("No playlist has that name.")}</div>
          ) : (
            shown.map((pl) => {
              const inPl = pl.tracks.some((t) => t.id === track.id);
              return (
                <button
                  key={pl.id}
                  onClick={() =>
                    inPl
                      ? removeTrackFromPlaylist(pl.id, track.id)
                      : addTrackToPlaylist(pl.id, track)
                  }
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "10px 12px",
                    borderRadius: "12px",
                    border: inPl
                      ? "1px solid rgba(110,231,183,0.7)"
                      : "1px solid rgba(255,255,255,0.12)",
                    background: inPl
                      ? "rgba(110,231,183,0.16)"
                      : "rgba(255,255,255,0.06)",
                    color: "white",
                    cursor: "pointer",
                  }}
                >
                  <span
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      fontSize: "0.88rem",
                    }}
                  >
                    <ListMusic size={15} />
                    {pl.name} ({pl.tracks.length})
                  </span>
                  {inPl ? (
                    <Check size={16} color="#6ee7b7" />
                  ) : (
                    <Plus size={16} />
                  )}
                </button>
              );
            })
          )}
        </div>
      </motion.div>
    </div>
  );
}