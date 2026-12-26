// Charts, new releases, internet radio, podcasts and audiobooks.
import { useState } from "react";
import { Check, ChevronLeft, Play, Plus, Radio, Search, Shuffle, Download } from "lucide-react";
import { KEEP } from "../autoEpisodes";
import { pushToast } from "../utils/toast";
import { useUiStore, type DiscoverTab } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { topArtists } from "../store/library";
import { useLoad } from "../useLoad";
import { playSongs, type SongName } from "../match";
import { shuffled } from "../utils/list";
import { audioEngine } from "../audio/audioEngine";
import { episodeTrack, loadProgress, stationTrack, type Album, type Episode, type Show, type Station } from "../discover";
import { LoadState } from "./LoadState";
import { EpisodeDownload } from "./EpisodeDownload";
import { AlbumGrid } from "./AlbumGrid";
import { Books } from "./Books";
import { NewEpisodes } from "./NewEpisodes";
import { useReleases } from "../useReleases";
import { artistKey } from "../store/blocking";
import { tr, locale } from "../i18n";
import { putKeyboardAway } from "../utils/keyboard";

const TABS: [DiscoverTab, string][] = [
  ["charts", tr("Charts")],
  ["new", tr("New Releases")],
  ["radio", tr("Radio")],
  ["podcasts", tr("Podcasts")],
  ["books", tr("Audiobooks")],
];

const COUNTRIES: [string, string][] = [
  ["us", tr("United States")], ["mx", tr("Mexico")], ["es", tr("Spain")], ["co", tr("Colombia")], ["ar", tr("Argentina")],
  ["do", tr("Dominican Republic")], ["gb", tr("United Kingdom")], ["ca", tr("Canada")], ["br", tr("Brazil")], ["fr", tr("France")],
  ["de", tr("Germany")], ["it", tr("Italy")], ["jp", tr("Japan")], ["kr", tr("South Korea")], ["in", tr("India")], ["ng", tr("Nigeria")],
];

const myCountry = () => {
  const region = (navigator.language.split("-")[1] ?? "").toLowerCase();
  return COUNTRIES.some(([code]) => code === region) ? region : "us";
};

function play(list: Track[], start = 0) {
  void audioEngine.unlock();
  usePlayerStore.getState().replaceQueueAndPlay(list, start);
}

export function DiscoverView() {
  const tab = useUiStore((s) => s.discoverTab);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)" }}>{tr("Discover")}</h1>
      <div className="pill-row" role="tablist" aria-label={tr("Discover")}>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`btn-glass pill ${tab === id ? "btn-glass-active" : ""}`}
            onClick={() => useUiStore.getState().openDiscover(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "charts" ? (
          <Charts />
        ) : tab === "new" ? (
          <NewReleases />
        ) : tab === "radio" ? (
          <Stations />
        ) : tab === "books" ? (
          <Books />
        ) : (
          <Podcasts />
        )}
      </div>
    </div>
  );
}

function Charts() {
  const [country, setCountry] = useState(myCountry);
  const result = useLoad<{ songs: (SongName & { album: string | null })[] }>(`/api/discover/charts?country=${country}`);
  const songs = result.data?.songs ?? [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <div className="pill-row">
        <select className="text-input" aria-label={tr("Chart country")} value={country} onChange={(e) => setCountry(e.target.value)}>
          {COUNTRIES.map(([code, name]) => (
            <option key={code} value={code}>{name}</option>
          ))}
        </select>
        <button className="pill pill-primary" disabled={!songs.length} onClick={() => void playSongs(songs)}>
          <Play size={15} fill="#0a0a0f" /> {tr("Play the Chart")}
        </button>
        <button className="btn-glass pill" disabled={!songs.length} onClick={() => void playSongs(shuffled(songs))}>
          <Shuffle size={15} /> {tr("Shuffle")}
        </button>
      </div>
      <LoadState result={result} />
      <ol className="song-list">
        {songs.map((song, i) => (
          <li key={`${i}-${song.title}`}>
            <button className="btn-glass song-row name-row" onClick={() => void playSongs(songs, i)}>
              <span className="row-number">{i + 1}</span>
              <img src={song.artwork} alt="" loading="lazy" className="row-cover" />
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{song.title}</span>
                <span className="ellipsis" style={{ display: "block", fontSize: "0.78rem", opacity: 0.72 }}>{song.artist}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}

function NewReleases() {
  const followed = usePlayerStore((s) => s.followedArtists);
  const followedList = useReleases([...followed].reverse());
  // Those followed have their own list; the other one is for the rest you play.
  const [artists] = useState(() => {
    const state = usePlayerStore.getState();
    const has = new Set(state.followedArtists.map(artistKey));
    return topArtists(state, 8 + has.size).filter((a) => !has.has(artistKey(a))).slice(0, 8);
  });
  const query = artists.map((a) => `artist=${encodeURIComponent(a)}`).join("&");
  const result = useLoad<{ albums: Album[] }>(artists.length ? `/api/discover/new?${query}` : null);

  if (!artists.length && !followed.length) {
    return (
      <div className="glass-panel notice">
        {tr("Follow an artist, or play and like a few songs, and their new releases show up here.")}
      </div>
    );
  }

  const note = (text: string) => <div className="glass-panel notice">{text}</div>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {followed.length > 0 && (
        <section aria-label={tr("From artists you follow")}>
          <h2 className="section-title">{tr("From artists you follow")}</h2>
          {followedList.albums === null ? (
            <div className="glass-panel notice" role="status">{tr("Looking for new releases...")}</div>
          ) : followedList.albums.length ? (
            <AlbumGrid albums={followedList.albums} showArtist />
          ) : (
            note(followedList.failed ? tr("Could not look them up just now.") : tr("Nothing new from them right now."))
          )}
        </section>
      )}
      {artists.length > 0 && (
        <section aria-label={tr("From artists you play")}>
          <h2 className="section-title">{tr("From artists you play")}</h2>
          <LoadState result={result} />
          {result.data &&
            (result.data.albums.length ? <AlbumGrid albums={result.data.albums} showArtist /> : note(tr("Nothing new from your artists right now.")))}
        </section>
      )}
    </div>
  );
}

function SearchBox({ placeholder, onSearch }: { placeholder: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState("");
  return (
    <form
      style={{ display: "flex", gap: "8px" }}
      onSubmit={(e) => {
        e.preventDefault();
        putKeyboardAway();
        onSearch(text.trim());
      }}
    >
      <input
        className="text-input"
        style={{ flex: 1, minWidth: 0 }}
        value={text}
        enterKeyHint="search"
        onChange={(e) => setText(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
      <button type="submit" className="btn-glass pill">
        <Search size={14} /> {tr("Search")}
      </button>
    </form>
  );
}

const GENRES = ["pop", "rock", "jazz", "classical", "news", "latin", "hip hop", "electronic", "lofi", "country"];

function Stations() {
  const [filter, setFilter] = useState<{ q: string; tag: string }>({ q: "", tag: "" });
  const query = new URLSearchParams(Object.entries(filter).filter(([, v]) => v));
  const result = useLoad<{ stations: Station[] }>(`/api/discover/radio?${query}`);
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const stations = result.data?.stations ?? [];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
      <SearchBox placeholder={tr("Search radio stations")} onSearch={(q) => setFilter({ q, tag: "" })} />
      <div className="pill-row">
        {GENRES.map((tag) => (
          <button
            key={tag}
            className={`btn-glass pill ${filter.tag === tag ? "btn-glass-active" : ""}`}
            aria-pressed={filter.tag === tag}
            onClick={() => setFilter({ q: "", tag: filter.tag === tag ? "" : tag })}
          >
            {tag}
          </button>
        ))}
      </div>
      <LoadState result={result} />
      {result.data && !stations.length && <div className="glass-panel notice">{tr("No stations found.")}</div>}
      <ul className="song-list">
        {stations.map((station, i) => (
          <li key={station.id}>
            <button
              className={`btn-glass song-row name-row ${playing === `radio-${station.id}` ? "song-row-playing" : ""}`}
              onClick={() => play(stations.map(stationTrack), i)}
            >
              {station.icon ? (
                <img src={station.icon} alt="" loading="lazy" className="row-cover" />
              ) : (
                <span className="row-cover" style={{ display: "grid", placeItems: "center" }}>
                  <Radio size={18} />
                </span>
              )}
              <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{station.name}</span>
                <span className="ellipsis" style={{ display: "block", fontSize: "0.78rem", opacity: 0.72 }}>
                  {[station.country, station.tags, station.quality].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Play size={15} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FollowButton({ show }: { show: Show }) {
  const followed = usePlayerStore((s) => s.followedShows.some((f) => f.id === show.id));
  return (
    <button
      className={`btn-glass pill ${followed ? "btn-glass-active" : ""}`}
      aria-pressed={followed}
      onClick={() => usePlayerStore.getState().toggleFollow(show)}
    >
      {followed ? <Check size={14} /> : <Plus size={14} />} {followed ? tr("Following") : tr("Follow")}
    </button>
  );
}

/** For a followed show: its newest episodes are saved without being asked. */
function AutoDownloadButton({ show }: { show: Show }) {
  const followed = usePlayerStore((s) => s.followedShows.some((f) => f.id === show.id));
  const on = usePlayerStore((s) => s.autoEpisodes.includes(show.id));
  if (!followed) return null;
  return (
    <button
      className={`btn-glass pill ${on ? "btn-glass-active" : ""}`}
      aria-pressed={on}
      onClick={() => {
        usePlayerStore.getState().toggleAutoEpisodes(show.id);
        if (!on) pushToast(tr("The newest {n} episodes download by themselves, and finished ones are cleared away.", { n: KEEP }), "info");
      }}
    >
      <Download size={14} /> {on ? tr("Auto-download on") : tr("Auto-download")}
    </button>
  );
}

function ShowGrid({ shows }: { shows: Show[] }) {
  return (
    <div className="album-grid">
      {shows.map((show) => (
        <button key={show.id} className="btn-glass album-card" onClick={() => useUiStore.getState().openDiscover("podcasts", show.id)}>
          <img src={show.artwork} alt="" loading="lazy" />
          <span className="ellipsis" style={{ fontWeight: 700 }}>{show.title}</span>
          <span className="ellipsis" style={{ fontSize: "0.74rem", opacity: 0.7 }}>{show.author}</span>
        </button>
      ))}
    </div>
  );
}

function Podcasts() {
  const showId = useUiStore((s) => s.showId);
  const followed = usePlayerStore((s) => s.followedShows);
  const [q, setQ] = useState("");
  const result = useLoad<{ shows: Show[] }>(q ? `/api/discover/podcasts?q=${encodeURIComponent(q)}` : null);
  if (showId) return <Episodes key={showId} id={showId} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <SearchBox placeholder={tr("Search podcasts")} onSearch={setQ} />
      <LoadState result={result} />
      {result.data &&
        (result.data.shows.length ? <ShowGrid shows={result.data.shows} /> : <div className="glass-panel notice">{tr("No podcasts found.")}</div>)}
      {followed.length > 0 && !q && <NewEpisodes shows={followed} />}
      {followed.length > 0 && (
        <section>
          <h2 className="section-title">{tr("Following")}</h2>
          <ShowGrid shows={followed} />
        </section>
      )}
      {!q && !followed.length && <div className="glass-panel notice">{tr("Search for a podcast and follow the ones you like.")}</div>}
    </div>
  );
}

function Episodes({ id }: { id: string }) {
  const result = useLoad<Show & { description: string; episodes: Episode[] }>(`/api/discover/podcast?id=${encodeURIComponent(id)}`);
  const [limit, setLimit] = useState(40);
  // Positions change while a podcast plays; only then is the list refreshed.
  usePlayerStore((s) => (s.tracks[s.currentIndex]?.source === "podcast" ? Math.floor(s.progress / 15) : 0));
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const progress = loadProgress();
  const show = result.data;
  const summary: Show | null = show && { id: show.id, title: show.title, author: show.author, artwork: show.artwork };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <button className="btn-glass pill" style={{ alignSelf: "flex-start" }} onClick={() => useUiStore.getState().openDiscover("podcasts")}>
        <ChevronLeft size={14} /> {tr("All podcasts")}
      </button>
      <LoadState result={result} />
      {show && summary && (
        <>
          <header className="glass-panel view-header">
            <div className="cover-collage">
              <img src={show.artwork} alt="" />
            </div>
            <div style={{ flex: 1, minWidth: "200px" }}>
              <div className="eyebrow">{tr("Podcast")}</div>
              <h2 style={{ fontSize: "1.4rem" }}>{show.title}</h2>
              <div style={{ fontSize: "0.82rem", opacity: 0.75 }}>{show.author}</div>
              <p style={{ fontSize: "0.8rem", opacity: 0.65, marginTop: "6px" }}>{show.description.slice(0, 240)}</p>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
              <FollowButton show={summary} />
              <AutoDownloadButton show={summary} />
            </div>
          </header>
          <ul className="song-list">
            {show.episodes.slice(0, limit).map((episode) => {
              const track = episodeTrack(summary, episode);
              const at = progress[track.id] ?? 0;
              const minutes = Math.round(episode.duration / 60);
              const state = at < 0 ? tr("Played") : at > 5 ? (episode.duration ? tr("{n} min left", { n: Math.max(1, Math.round((episode.duration - at) / 60)) }) : tr("Started")) : minutes ? tr("{n} min", { n: minutes }) : "";
              return (
                <li key={episode.guid} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <button
                    className={`btn-glass song-row name-row ${playing === track.id ? "song-row-playing" : ""}`}
                    style={{ flex: 1, minWidth: 0, opacity: at < 0 ? 0.55 : 1 }}
                    onClick={() => play([track])}
                  >
                    <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                      <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{episode.title}</span>
                      <span className="ellipsis" style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>
                        {[episode.date ? new Date(episode.date).toLocaleDateString(locale(), { month: "short", day: "numeric", year: "numeric" }) : "", state]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <Play size={15} />
                  </button>
                  <EpisodeDownload track={track} />
                </li>
              );
            })}
          </ul>
          {show.episodes.length > limit && (
            <button className="btn-glass pill" style={{ alignSelf: "center" }} onClick={() => setLimit(limit + 40)}>
              {tr("Show more")}
            </button>
          )}
        </>
      )}
    </div>
  );
}
