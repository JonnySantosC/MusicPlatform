// One search result. Redrawn only when something about it changes, so liking a
// song or finishing a download does not rebuild the whole list.
import { memo } from "react";
import { Download, Heart, ListEnd, ListMusic, ListPlus, Loader2, Play, Plus, Trash2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";
import { ArtistLink, MoreButton, Quality } from "./SongActions";
import { songMenu } from "../songMenu";
import { rowSwipe } from "../rowSwipe";
import { tr } from "../i18n";

export interface RowActions {
  playAll: (track: Track) => void;
  download: (track: Track) => void;
  remove: (track: Track) => void;
  pick: (track: Track) => void;
}

interface Props {
  track: Track;
  index: number;
  liked: boolean;
  cached: boolean;
  downloading: boolean;
  actions: RowActions;
}

const play = (track: Track) => {
  void audioEngine.unlock();
  usePlayerStore.getState().playTrackNow(track);
};

export const SearchRow = memo(function SearchRow({ track, index, liked, cached, downloading, actions }: Props) {
  const mins = track.duration ? Math.floor(track.duration / 60) : 0;
  const secs = track.duration ? Math.floor(track.duration % 60) : 0;
  return (
    <div
      className="glass-panel search-row"
      {...songMenu(track)}
      {...rowSwipe(track)}
      style={{ animationDelay: `${(index % 20) * 25}ms` }}
    >
      <img loading="lazy" decoding="async" src={track.coverUrl} alt={track.title} className="row-art" />
      {/* Tapping the song plays it. */}
      <div className="row-text" onClick={() => play(track)}>
        <div className="row-title">{track.title}</div>
        <div className="row-sub">
          <ArtistLink artist={track.artist} /> <Quality value={track.quality} /> ·{" "}
          {track.source === "local" ? tr("On this computer") : cached ? tr("Downloaded Offline") : tr("Online Stream")}
          {track.duration ? ` · ${mins}:${secs.toString().padStart(2, "0")}` : ""}
        </div>
      </div>

      <div className="row-actions">
        <button aria-label={tr("Play")} onClick={() => play(track)} className="row-play">
          <Play size={14} fill="#0a0a0f" /> <span className="play-word">{tr("Play")}</span>
        </button>

        <button
          onClick={() => {
            void audioEngine.unlock();
            actions.playAll(track);
          }}
          className="btn-glass row-extra row-icon"
          aria-label={tr("Play all results starting here")}
          title={tr("Play all results starting here")}
        >
          <ListMusic size={15} />
        </button>

        <button
          onClick={() => {
            usePlayerStore.getState().playNext(track);
            pushToast(tr("Will play next"), "info");
          }}
          className="btn-glass row-extra row-icon"
          aria-label={tr("Play next")}
          title={tr("Play next")}
        >
          <ListEnd size={15} />
        </button>

        <button
          onClick={() => {
            usePlayerStore.getState().addToQueue(track);
            pushToast(tr("Added to queue"), "success");
          }}
          className="btn-glass row-extra row-icon"
          aria-label={tr("Add to queue")}
          title={tr("Add to queue")}
        >
          <ListPlus size={15} />
        </button>

        <button
          onClick={() => actions.pick(track)}
          className="btn-glass row-extra row-icon"
          aria-label={tr("Add to playlist")}
          title={tr("Add to playlist")}
        >
          <Plus size={15} />
        </button>

        <button
          onClick={() => usePlayerStore.getState().toggleFavorite(track)}
          className={`btn-glass row-extra row-icon ${liked ? "btn-glass-active row-liked" : ""}`}
          aria-label={tr("Favorite")}
          title={tr("Favorite")}
        >
          <Heart size={15} fill={liked ? "#ff6b9d" : "none"} />
        </button>

        {track.source === "youtube" &&
          (cached ? (
            <ConfirmButton
              onConfirm={() => actions.remove(track)}
              confirmLabel={tr("Remove?")}
              className="btn-glass row-icon row-saved"
              aria-label={tr("Remove offline download")}
              title={tr("Remove offline download")}
            >
              <Trash2 size={15} />
            </ConfirmButton>
          ) : (
            <button
              onClick={() => actions.download(track)}
              disabled={downloading}
              // On the narrowest phones it lives in the song's menu only.
              className="btn-glass row-download row-icon"
              aria-label={tr("Download offline")}
              title={tr("Download offline")}
            >
              {downloading ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
            </button>
          ))}
        <MoreButton track={track} />
      </div>
    </div>
  );
});
