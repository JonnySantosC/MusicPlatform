import type { ReactNode } from "react";
import { Play } from "lucide-react";
import type { Track } from "../store/player";
import { ArtistLink, MoreButton, Quality } from "./SongActions";
import { songMenu } from "../songMenu";
import { rowSwipe } from "../rowSwipe";
import { tr } from "../i18n";

/** One song in a list: artwork, title, artist, play button, menu and extra actions. */
export function TrackRow({
  track,
  detail,
  onPlay,
  children,
}: {
  track: Track;
  detail?: string;
  onPlay: () => void;
  children?: ReactNode;
}) {
  return (
    <div
      className="glass-panel track-row"
      {...songMenu(track)}
      {...rowSwipe(track)}
      style={{
        display: "flex",
        alignItems: "center",
        gap: "12px",
        padding: "10px 14px",
        borderRadius: "14px",
      }}
    >
      <img
        src={track.coverUrl}
        alt=""
        loading="lazy"
        style={{ width: 46, height: 46, borderRadius: 10, objectFit: "cover", flexShrink: 0 }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={ellipsis({ fontWeight: 700 })}>{track.title}</div>
        <div style={ellipsis({ fontSize: "0.8rem", opacity: 0.72 })}>
          <ArtistLink artist={track.artist} /> <Quality value={track.quality} />
          {detail ? ` · ${detail}` : ""}
        </div>
      </div>
      <button
        onClick={onPlay}
        className="btn-glass"
        aria-label={tr("Play {title}", { title: track.title })}
        title={tr("Play")}
        style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
      >
        <Play size={15} />
      </button>
      {children}
      <MoreButton track={track} />
    </div>
  );
}

const ellipsis = (extra: React.CSSProperties): React.CSSProperties => ({
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
  ...extra,
});
