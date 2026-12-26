// "New episodes" above the podcasts you follow.
import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { loadProgress, type Show } from "../discover";
import { fetchFeeds, type Feed } from "../dailyDrive";
import { newest, SHOWS_ASKED } from "../newEpisodes";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { tr, locale } from "../i18n";
import { useNow } from "../useNow";
import { EpisodeDownload } from "./EpisodeDownload";

export function NewEpisodes({ shows }: { shows: Show[] }) {
  const asked = shows.slice(-SHOWS_ASKED);
  const ids = asked.map((s) => s.id).join(",");
  const [feeds, setFeeds] = useState<{ ids: string; feeds: Feed[] } | null>(null);
  // Positions change while a podcast plays; only then is the list refreshed.
  usePlayerStore((s) => (s.tracks[s.currentIndex]?.source === "podcast" ? Math.floor(s.progress / 15) : 0));
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const now = useNow();

  useEffect(() => {
    const controller = new AbortController();
    void fetchFeeds(ids.split(","), controller.signal).then((all) => {
      if (!controller.signal.aborted) setFeeds({ ids, feeds: all });
    });
    return () => controller.abort();
  }, [ids]);

  const list = feeds?.ids === ids ? newest(feeds.feeds, loadProgress(), now) : null;
  if (list && !list.length) return null;

  const play = (track: Track) => {
    void audioEngine.unlock();
    usePlayerStore.getState().playTrackNow(track);
  };

  return (
    <section aria-label={tr("New episodes")}>
      <h2 className="section-title">{tr("New Episodes")}</h2>
      {!list ? (
        <p role="status" style={{ fontSize: "0.82rem", opacity: 0.7 }}>{tr("Looking for new episodes...")}</p>
      ) : (
        <ul className="song-list">
          {list.map(({ track, date, at }) => (
            <li key={track.id} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <button className={`btn-glass song-row name-row ${playing === track.id ? "song-row-playing" : ""}`} style={{ flex: 1, minWidth: 0 }} onClick={() => play(track)}>
                <img src={track.coverUrl} alt="" loading="lazy" style={{ width: 40, height: 40, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{track.title}</span>
                  <span className="ellipsis" style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>
                    {[track.artist, new Date(date).toLocaleDateString(locale(), { month: "short", day: "numeric" }), at > 5 ? tr("Started") : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Play size={15} />
              </button>
              <EpisodeDownload track={track} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
