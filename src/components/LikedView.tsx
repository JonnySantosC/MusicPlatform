import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { arrange, ROWS, songScores, type SongSort } from "../utils/list";
import { MoreRows } from "./MoreRows";
import { Heart, Play, Shuffle, HardDriveDownload, Trash2, ListPlus } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { ArtistLink, MoreButton } from "./SongActions";
import { songMenu } from "../songMenu";
import { rowSwipe } from "../rowSwipe";
import { pushUndo } from "../utils/toast";
import { tr, trn } from "../i18n";
import { warmFirst } from "../warm";

const NONE_PLAYED: Record<string, { count: number }> = {};
const NO_HISTORY: { id: string; at: number }[] = [];

export function LikedView() {
  const {
    favoriteTracks,
    favorites,
    playTrackNow,
    addToQueue,
    toggleFavorite,
    replaceQueueAndPlay,
  } = usePlayerStore(
    useShallow((s) => ({
      favoriteTracks: s.favoriteTracks,
      favorites: s.favorites,
      playTrackNow: s.playTrackNow,
      addToQueue: s.addToQueue,
      toggleFavorite: s.toggleFavorite,
      replaceQueueAndPlay: s.replaceQueueAndPlay,
    }))
  );

  // Keep list in sync if an old ID-only favorite exists without a Track object
  const allLiked = useMemo(() => {
    const ids = new Set(favorites);
    return favoriteTracks.filter((t) => ids.has(t.id));
  }, [favoriteTracks, favorites]);
  const keep = usePlayerStore((s) => s.autoOfflineLikes);
  // Its first songs are fetched ahead, to start at once when pressed.
  useEffect(() => warmFirst(usePlayerStore.getState().favoriteTracks), []);
  const [query, setQuery] = useState("");
  // Only this many are drawn at once; all of them still play.
  const [limit, setLimit] = useState(ROWS);
  const [sort, setSort] = useState<SongSort>("custom");
  // What is on screen is also what plays.
  const typed = useDeferredValue(query);
  // Followed only while the order comes from them: otherwise every counted play
  // would redraw the whole list.
  const playCounts = usePlayerStore((s) => (sort === "plays" ? s.playCounts : NONE_PLAYED));
  const history = usePlayerStore((s) => (sort === "recent" ? s.playHistory : NO_HISTORY));
  const likedTracks = useMemo(
    () => arrange(allLiked, typed, sort, songScores(sort, playCounts, history)),
    [allLiked, typed, sort, playCounts, history]
  );

  function playLiked(from: number) {
    void audioEngine.unlock();
    replaceQueueAndPlay(likedTracks, from);
    usePlayerStore.getState().rememberPlace({ type: "liked", id: "liked", name: tr("Liked Music") });
  }

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "20px",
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
          <Heart size={28} fill="#ff4d8d" color="#ff4d8d" />
          {tr("Liked Music")}
        </h1>
        <p style={{ opacity: 0.72, fontSize: "0.9rem" }}>
          {trn(allLiked.length, "{n} favorited song.", "{n} favorited songs.")}
        </p>
      </div>

      {allLiked.length > 0 && (
        <div className="pill-row">
          <button className="pill pill-primary" onClick={() => playLiked(0)} disabled={!likedTracks.length}>
            <Play size={15} fill="#0a0a0f" /> {tr("Play All")}
          </button>
          <button
            className="btn-glass pill"
            disabled={!likedTracks.length}
            onClick={() => {
              void audioEngine.unlock();
              replaceQueueAndPlay(shuffleForPlay(likedTracks), 0);
            }}
          >
            <Shuffle size={15} /> {tr("Shuffle")}
          </button>
          <button
            className={`btn-glass pill ${keep ? "btn-glass-active" : ""}`}
            aria-pressed={keep}
            title={tr("Saves every liked song for offline, including ones you like later")}
            onClick={() => usePlayerStore.getState().toggleAutoOfflineLikes()}
          >
            <HardDriveDownload size={15} /> {tr("Keep Downloaded")}
          </button>
        </div>
      )}

      {allLiked.length > 1 && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={tr("Find in Liked Music")}
            placeholder={tr("Find in Liked Music...")}
            className="text-input"
            style={{ flex: 1, minWidth: "180px" }}
          />
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SongSort)}
            aria-label={tr("Sort Liked Music")}
            className="text-input"
          >
            <option value="custom">{tr("Date liked")}</option>
            <option value="title">{tr("Title")}</option>
            <option value="artist">{tr("Artist")}</option>
            <option value="duration">{tr("Length")}</option>
            <option value="plays">{tr("Most played")}</option>
            <option value="recent">{tr("Recently played")}</option>
          </select>
        </div>
      )}

      {allLiked.length === 0 ? (
        <div
          className="glass-panel"
          style={{ padding: "28px", borderRadius: "18px", opacity: 0.75 }}
        >
          {tr("Click the ❤ icon on any track or in the player bar to save your liked music here.")}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {!likedTracks.length && <div className="glass-panel notice">{tr('No liked songs match "{query}".', { query })}</div>}
          {likedTracks.slice(0, limit).map((track, idx) => (
            <div
              key={track.id}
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
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: 10,
                  objectFit: "cover",
                  flexShrink: 0,
                }}
              />
              <div
                onClick={() => {
                  playLiked(idx);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    playLiked(idx);
                  }
                }}
                style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {track.title}
                </div>
                <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>
                  <ArtistLink artist={track.artist} />
                </div>
              </div>
              <button
                onClick={() => {
                  void audioEngine.unlock();
                  playTrackNow(track);
                }}
                style={iconBtn}
                aria-label={tr("Play now")}
                title={tr("Play now")}
              >
                <Play size={15} />
              </button>
              <button
                onClick={() => addToQueue(track)}
                style={iconBtn}
                aria-label={tr("Add to queue")}
                title={tr("Add to queue")}
              >
                <ListPlus size={15} />
              </button>
              <button
                onClick={() => {
                  toggleFavorite(track);
                  pushUndo(tr("Removed \"{title}\" from liked", { title: track.title }), () => {
                    const store = usePlayerStore.getState();
                    if (!store.favorites.includes(track.id)) store.toggleFavorite(track);
                  });
                }}
                style={iconBtn}
                aria-label={tr("Remove from liked")}
                title={tr("Remove from liked")}
              >
                <Trash2 size={15} />
              </button>
              <MoreButton track={track} />
            </div>
          ))}
          {likedTracks.length > limit && <MoreRows onMore={() => setLimit((n) => n + ROWS)} />}
        </div>
      )}
    </div>
  );
}

const iconBtn: React.CSSProperties = {
  background: "rgba(255,255,255,0.1)",
  border: "1px solid rgba(255,255,255,0.18)",
  color: "white",
  width: 32,
  height: 32,
  borderRadius: 9,
  display: "grid",
  placeItems: "center",
  cursor: "pointer",
  flexShrink: 0,
};