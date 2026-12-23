// The saved moments, listed in Library.
import { BookmarkMinus, Play } from "lucide-react";
import { playBookmark } from "../bookmarks";
import { usePlayerStore } from "../store/player";
import { pushUndo } from "../utils/toast";
import { formatTime } from "../utils/time";

export function Bookmarks() {
  const bookmarks = usePlayerStore((s) => s.bookmarks);
  if (!bookmarks.length) return null;
  return (
    <section className="glass-panel bookmarks" aria-label="Bookmarks">
      <div style={{ fontWeight: 700 }}>Bookmarks</div>
      <ul>
        {bookmarks.map((mark) => (
          <li key={mark.id}>
            <img src={mark.track.coverUrl} alt="" loading="lazy" className="row-cover" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="ellipsis" style={{ fontWeight: 700 }}>{mark.track.title}</div>
              <div className="ellipsis" style={{ fontSize: "0.8rem", opacity: 0.74 }}>
                {formatTime(mark.at)} · {mark.track.artist}
              </div>
            </div>
            <button
              className="btn-glass mark-button"
              aria-label={`Play ${mark.track.title} from ${formatTime(mark.at)}`}
              title="Play from here"
              onClick={() => playBookmark(mark)}
            >
              <Play size={15} />
            </button>
            <button
              className="btn-glass mark-button"
              aria-label={`Remove the bookmark at ${formatTime(mark.at)} of ${mark.track.title}`}
              title="Remove"
              onClick={() => {
                const before = usePlayerStore.getState().bookmarks;
                usePlayerStore.getState().removeBookmark(mark.id);
                pushUndo("Bookmark removed", () => {
                  const now = usePlayerStore.getState().bookmarks;
                  if (!now.some((b) => b.id === mark.id)) {
                    const next = [...now];
                    next.splice(before.indexOf(mark), 0, mark);
                    usePlayerStore.setState({ bookmarks: next });
                  }
                });
              }}
            >
              <BookmarkMinus size={15} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
