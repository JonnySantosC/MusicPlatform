// What you and a song have been up to: plays, likes and where it is kept.
import { usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { locale, tr, trn } from "../i18n";

export function SongHistory({ track }: { track: Track }) {
  const plays = usePlayerStore((s) => s.playCounts[track.id]?.count ?? 0);
  const last = usePlayerStore((s) => s.playHistory.reduce((at, h) => (h.id === track.id ? Math.max(at, h.at) : at), 0));
  const liked = usePlayerStore((s) => s.favorites.includes(track.id));
  const playlists = usePlayerStore((s) => s.playlists);
  const holding = playlists.filter((p) => p.tracks.some((t) => t.id === track.id));

  return (
    <div className="song-history">
      <strong>{tr("Your history with this song")}</strong>
      <div>
        {plays ? trn(plays, "Played {n} time", "Played {n} times") : tr("Not played yet")}
        {last > 0 &&
          " · " + tr("Last played {date}", { date: new Date(last).toLocaleDateString(locale(), { year: "numeric", month: "short", day: "numeric" }) })}
      </div>
      {liked && <div>{tr("In Liked Music")}</div>}
      {holding.length > 0 && (
        <div className="song-history-lists">
          <span>{tr("In these playlists")}</span>
          {holding.map((p) => (
            <button
              key={p.id}
              className="btn-glass"
              onClick={() => {
                useUiStore.getState().showInfo(null);
                useUiStore.getState().openPlaylist(p.id);
              }}
            >
              {p.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
