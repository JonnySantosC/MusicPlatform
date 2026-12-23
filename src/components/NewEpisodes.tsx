// "New episodes" above the podcasts you follow.
import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { loadProgress, type Episode, type Show } from "../discover";
import { newest, SHOWS_ASKED } from "../newEpisodes";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { fetchWithin } from "../utils/apiFetch";

interface Feed {
  show: Show;
  episodes: Episode[];
}

export function NewEpisodes({ shows }: { shows: Show[] }) {
  const asked = shows.slice(-SHOWS_ASKED);
  const ids = asked.map((s) => s.id).join(",");
  const [feeds, setFeeds] = useState<{ ids: string; feeds: Feed[] } | null>(null);
  // Positions change while a podcast plays; only then is the list refreshed.
  usePlayerStore((s) => (s.tracks[s.currentIndex]?.source === "podcast" ? Math.floor(s.progress / 15) : 0));
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all(
      ids.split(",").map(async (id) => {
        try {
          const res = await fetchWithin(30_000, `/api/discover/podcast?id=${encodeURIComponent(id)}`, { signal: controller.signal });
          const data: (Show & { episodes: Episode[] }) | null = res.ok ? await res.json() : null;
          return data && { show: { id: data.id, title: data.title, author: data.author, artwork: data.artwork }, episodes: data.episodes };
        } catch {
          return null; // one show that cannot be reached does not hide the rest
        }
      })
    ).then((all) => {
      if (!controller.signal.aborted) setFeeds({ ids, feeds: all.filter((f): f is Feed => f !== null) });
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
    <section aria-label="New episodes">
      <h2 className="section-title">New Episodes</h2>
      {!list ? (
        <p role="status" style={{ fontSize: "0.82rem", opacity: 0.7 }}>Looking for new episodes...</p>
      ) : (
        <ul className="song-list">
          {list.map(({ track, date, at }) => (
            <li key={track.id}>
              <button className={`btn-glass song-row name-row ${playing === track.id ? "song-row-playing" : ""}`} onClick={() => play(track)}>
                <img src={track.coverUrl} alt="" loading="lazy" style={{ width: 40, height: 40, borderRadius: 8, objectFit: "cover", flexShrink: 0 }} />
                <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                  <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{track.title}</span>
                  <span className="ellipsis" style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>
                    {[track.artist, new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" }), at > 5 ? "Started" : ""]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <Play size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
