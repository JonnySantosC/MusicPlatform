import { useEffect, useMemo, useState } from "react";
import { Ban, Check, Loader2, Play, Plus, Radio, Shuffle, User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { artistKey, artistName } from "../store/blocking";
import { knownTracks } from "../store/library";
import { audioEngine } from "../audio/audioEngine";
import { pushToast, pushUndo } from "../utils/toast";
import { startRadio } from "../radio";
import { TrackRow } from "./TrackRow";
import { PinButton } from "./PinButton";
import { Concerts } from "./Concerts";
import { FansAlsoLike } from "./FansAlsoLike";
import { AlbumGrid } from "./AlbumGrid";
import { useLoad } from "../useLoad";
import type { Album } from "../discover";
import { arrange, turned } from "../utils/list";
import { useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { warmFirst } from "../warm";
import { tr, trn, said } from "../i18n";

type Found = { key: string; tracks: Track[]; matched: boolean; error: string | null };

const SORTS = ["custom", "title", "duration"] as const;

export function ArtistView() {
  // One mix is being fetched: a second press would only ask for it again.
  const [starting, setStarting] = useState(false);
  const artist = useUiStore((s) => s.artist) ?? "";
  const name = artistName(artist);
  const key = artistKey(artist);

  const library = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      favorites: s.favorites,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      localTracks: s.localTracks,
      offlineTracks: s.offlineTracks,
      playCounts: s.playCounts,
      playHistory: s.playHistory,
    }))
  );
  const blocked = usePlayerStore((s) => s.blockedArtists.some((a) => artistKey(a) === key));
  const following = usePlayerStore((s) => s.followedArtists.some((a) => artistKey(a) === key));

  const yours = useMemo(
    () =>
      [...knownTracks(library).values()]
        .filter((t) => artistKey(t.artist) === key)
        .sort((a, b) => (library.playCounts[b.id]?.count ?? 0) - (library.playCounts[a.id]?.count ?? 0)),
    [library, key]
  );
  const plays = yours.reduce((sum, t) => sum + (library.playCounts[t.id]?.count ?? 0), 0);

  const [found, setFound] = useState<Found | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/search?q=${encodeURIComponent(name)}`, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || tr("Search failed."));
        if (controller.signal.aborted) return;
        const all: Track[] = data?.results ?? [];
        const own = all.filter((t) => {
          const other = artistKey(t.artist);
          return other.includes(key) || key.includes(other);
        });
        setFound({ key, tracks: own.length ? own : all, matched: own.length > 0, error: null });
        warmFirst(own.length ? own : all);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        const error = err instanceof Error ? err.message : tr("Search failed.");
        setFound({ key, tracks: [], matched: false, error });
      });
    return () => controller.abort();
  }, [name, key, attempt]);

  const albums = useLoad<{ albums: Album[] }>(`/api/discover/albums?artist=${encodeURIComponent(name)}`).data?.albums ?? [];

  // Results for the previous artist are ignored while the new ones load.
  const current = found?.key === key ? found : null;
  const others = useMemo(() => {
    const mine = new Set(yours.map((t) => t.id));
    return (current?.tracks ?? []).filter((t) => !mine.has(t.id));
  }, [yours, current]);
  // The artist's picture does not change with the order of the songs.
  const face = (yours[0] ?? others[0])?.coverUrl;
  const sort = useSorting("artist", SORTS);
  const own = useMemo(() => turned(arrange(yours, "", sort.by), sort.reverse), [yours, sort.by, sort.reverse]);
  const more = useMemo(() => turned(arrange(others, "", sort.by), sort.reverse), [others, sort.by, sort.reverse]);
  const everything = [...own, ...more];

  const play = (list: Track[], start = 0) => {
    void audioEngine.unlock();
    const store = usePlayerStore.getState();
    store.replaceQueueAndPlay(list, start);
    store.rememberPlace({ type: "artist", id: name, name, cover: face });
  };

  function toggleBlock() {
    const store = usePlayerStore.getState();
    if (blocked) {
      store.unblockArtist(name);
      pushToast(tr("{name} can be played again", { name }), "success");
      return;
    }
    store.blockArtist(name);
    pushUndo(tr("{name} will not be played", { name }), () => usePlayerStore.getState().unblockArtist(name));
  }

  const list = (tracks: Track[]) => (
    <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
      {tracks.map((track) => (
        <TrackRow
          key={track.id}
          track={track}
          onPlay={() => play(everything, everything.indexOf(track))}
        />
      ))}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
      <header className="glass-panel view-header">
        <div className="artist-avatar">
          {face ? <img src={face} alt="" /> : <User size={40} />}
        </div>
        <div style={{ flex: 1, minWidth: "200px" }}>
          <div className="eyebrow">{tr("Artist")}</div>
          <h1 style={{ fontSize: "clamp(1.5rem, 2.2vw, 2.3rem)" }}>{name}</h1>
          <div style={{ fontSize: "0.85rem", opacity: 0.76 }}>
            {tr("{n} in your library", { n: yours.length })} · {trn(plays, "{n} play", "{n} plays")}
          </div>
        </div>
        <div className="pill-row">
          <button className="pill pill-primary" onClick={() => play(everything)} disabled={blocked || !everything.length}>
            <Play size={15} fill="#0a0a0f" /> {tr("Play")}
          </button>
          <button className="btn-glass pill" onClick={() => play(shuffleForPlay(everything))} disabled={blocked || !everything.length}>
            <Shuffle size={15} /> {tr("Shuffle")}
          </button>
          <button className="btn-glass pill" onClick={() => {
              setStarting(true);
              void startRadio(`${name} mix`, name).finally(() => setStarting(false));
            }}
            disabled={blocked || starting}>
            <Radio size={15} /> {tr("Radio")}
          </button>
          <button
            className={`btn-glass pill ${following ? "btn-glass-active" : ""}`}
            aria-pressed={following}
            title={tr("Their new releases show up on Home")}
            onClick={() => usePlayerStore.getState().toggleFollowArtist(name)}
          >
            {following ? <Check size={15} /> : <Plus size={15} />} {following ? tr("Following") : tr("Follow")}
          </button>
          <PinButton pin={{ type: "artist", id: name }} />
          <button className={`btn-glass pill ${blocked ? "btn-glass-active" : ""}`} onClick={toggleBlock}>
            <Ban size={15} /> {blocked ? tr("Allow Again") : tr("Don't Play This Artist")}
          </button>
        </div>
      </header>

      {blocked && (
        <div className="glass-panel notice">
          {tr("You asked not to hear {name}. Shuffle, mixes and autoplay leave them out.", { name })}
        </div>
      )}

      {everything.length > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <SortControl
            label={tr("Sort songs")}
            sort={sort}
            options={[
              ["custom", tr("List order")],
              ["title", tr("Title")],
              ["duration", tr("Length")],
            ]}
          />
        </div>
      )}

      {own.length > 0 && (
        <section>
          <h2 className="section-title">{tr("In your library")}</h2>
          {list(own)}
        </section>
      )}

      {albums.length > 0 && (
        <section>
          <h2 className="section-title">{tr("Albums and singles")}</h2>
          <AlbumGrid albums={albums.slice(0, 18)} />
        </section>
      )}

      <FansAlsoLike artist={name} />

      <Concerts artist={name} />

      <section>
        <h2 className="section-title">
          {current && !current.matched ? tr("Related results") : tr("More from this artist")}
        </h2>
        {!current ? (
          <div className="glass-panel notice" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
            <Loader2 size={16} className="spin" /> {tr("Looking up songs...")}
          </div>
        ) : current.error ? (
          <div className="glass-panel notice">
            {said(current.error)}{" "}
            <button
              className="btn-glass pill"
              onClick={() => {
                setFound(null);
                setAttempt((n) => n + 1);
              }}
            >
              {tr("Try again")}
            </button>
          </div>
        ) : more.length ? (
          list(more)
        ) : (
          <div className="glass-panel notice">{tr("Nothing new to show.")}</div>
        )}
      </section>
    </div>
  );
}
