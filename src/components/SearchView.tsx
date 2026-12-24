import { listen, voiceSupported } from "../voice";
import { useEffect, useRef, useState } from "react";
import {
  Search,
  Play,
  Loader2,
  Disc3,
  ListPlus,
  ListEnd,
  Heart,
  Download,
  Trash2,
  ListMusic,
  Globe,
  Plus, Mic,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { audioEngine } from "../audio/audioEngine";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { pushToast } from "../utils/toast";
import { downloadOffline, removeOffline } from "../offline";
import { ConfirmButton } from "./ConfirmButton";
import { ArtistLink, MoreButton, Quality } from "./SongActions";
import { songMenu } from "../songMenu";
import { rowSwipe } from "../rowSwipe";
import { videoLink } from "../links";
import { fetchWithin } from "../utils/apiFetch";
import { followingPage } from "../searchPages";
import { readRegistry } from "../profiles";
import { MoodTiles } from "./MoodTiles";
import { LibraryMatches } from "./LibraryMatches";
import { tr, trn, said } from "../i18n";

type DurationFilter =
  | "all"
  | "short"
  | "medium"
  | "long"
  | "unknown"
  | "downloaded";

// The last "search for this" request already handled (the page can remount).
let handledRequest = 0;

const offlineFlags = (list: Track[]) =>
  Object.fromEntries(list.map((t) => [t.id, t.source === "youtube" && Boolean(t.cached)]));

/** Kept outside the page, so leaving it and coming back cannot revive an old one. */
const newestSearch: { id: number; abort?: AbortController; loadingMore?: boolean } = { id: 0 };

export function SearchView() {
  const { query, source: sourceMode, results, lossless = false, asked = "", next, more = "idle" } = useUiStore((s) => s.search);
  const end = useRef<HTMLDivElement | null>(null);
  const searchRequest = useUiStore((s) => s.searchRequest);
  const setSearch = useUiStore((s) => s.setSearch);
  const setQuery = (value: string) => setSearch({ query: value });
  const setSourceMode = (value: "youtube" | "archive") => setSearch({ source: value });
  const recentSearches = usePlayerStore((s) => s.recentSearches);
  const [durationFilter, setDurationFilter] = useState<DurationFilter>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cachedIds, setCachedIds] = useState<Record<string, boolean>>(() => offlineFlags(results));
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);

  const {
    playTrackNow,
    replaceQueueAndPlay,
    playNext,
    addToQueue,
    toggleFavorite,
    favorites,
    offlineOnly,
  } = usePlayerStore(
    useShallow((s) => ({
      playTrackNow: s.playTrackNow,
      replaceQueueAndPlay: s.replaceQueueAndPlay,
      playNext: s.playNext,
      addToQueue: s.addToQueue,
      toggleFavorite: s.toggleFavorite,
      favorites: s.favorites,
      offlineOnly: s.offlineOnly,
    }))
  );

  async function runSearch(raw: string) {
    const q = raw.trim();
    if (!q) return;
    // Only the newest search may show its answer.
    const mine = newestSearch.id + 1;
    newestSearch.id = mine;
    newestSearch.abort?.abort();
    const abort = new AbortController();
    newestSearch.abort = abort;
    newestSearch.loadingMore = false;
    setSearch({ next: undefined, more: undefined, asked: q });
    const { source, lossless } = useUiStore.getState().search;
    setLoading(true);
    setError(null);
    // A pasted link plays that song straight away.
    const link = videoLink(q);
    try {
      const endpoint = link
        ? `/api/search?q=${encodeURIComponent(link)}`
        : source === "archive"
          ? `/api/archive/search?q=${encodeURIComponent(q)}${lossless ? "&lossless=1" : ""}`
          : `/api/search?q=${encodeURIComponent(q)}`;
      const res = await fetchWithin(60_000, endpoint, { signal: abort.signal });
      const data = await res.json().catch(() => null);
      if (mine !== newestSearch.id) return;
      // An answer cut off half way has no results to read.
      if (!res.ok || !data) {
        throw new Error(data?.error || tr("Search failed. Try again."));
      }
      const list: Track[] = data.results || [];
      setSearch({ results: list, next: data.more ? followingPage(endpoint) : undefined });
      setCachedIds(offlineFlags(list));
      if (!link) usePlayerStore.getState().addSearch(q);
      else if (list[0]) usePlayerStore.getState().playTrackNow(list[0]);
    } catch (err) {
      if (mine !== newestSearch.id) return;
      setError(err instanceof Error ? err.message : tr("Search failed. Try again."));
      setSearch({ results: [] });
    } finally {
      if (mine === newestSearch.id) setLoading(false);
    }
  }

  /** Adds the next results to the ones on screen. */
  async function loadMore() {
    const endpoint = useUiStore.getState().search.next;
    if (!endpoint || newestSearch.loadingMore) return;
    const mine = newestSearch.id;
    newestSearch.loadingMore = true;
    setSearch({ more: "loading" });
    try {
      const res = await fetchWithin(60_000, endpoint, { signal: newestSearch.abort?.signal });
      const data = await res.json();
      if (mine !== newestSearch.id) return; // a new search has started
      if (!res.ok) throw new Error(data?.error || tr("Search failed"));
      const shown = useUiStore.getState().search.results;
      const known = new Set(shown.map((t) => t.id));
      const added = ((data.results || []) as Track[]).filter((t) => !known.has(t.id));
      setSearch({
        results: [...shown, ...added],
        // Stop once a page brings nothing new.
        next: added.length && data.more ? followingPage(endpoint) : undefined,
        more: undefined,
      });
    } catch {
      if (mine === newestSearch.id) setSearch({ more: "failed" });
    } finally {
      if (mine === newestSearch.id) newestSearch.loadingMore = false;
    }
  }

  // Reaching the end of the list brings the next results by itself.
  const autoLoad = Boolean(next) && more === "idle" && !offlineOnly && durationFilter !== "downloaded";
  useEffect(() => {
    const mark = end.current;
    if (!autoLoad || !mark || !("IntersectionObserver" in window)) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void loadMore();
      },
      { root: mark.closest("main"), rootMargin: "0px 0px 500px 0px" }
    );
    watcher.observe(mark);
    return () => watcher.disconnect();
    // loadMore reads from the store, so these are all that matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoLoad, next]);

  // Searches asked for elsewhere, such as from the command bar.
  useEffect(() => {
    if (searchRequest === handledRequest) return;
    handledRequest = searchRequest;
    queueMicrotask(() => void runSearch(useUiStore.getState().search.query));
    // runSearch only uses stores and setters, so the request number is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchRequest]);

  function handleSearch(e: React.SyntheticEvent) {
    e.preventDefault();
    void runSearch(query);
  }

  const [hearing, setHearing] = useState(false);
  function speak() {
    setHearing(true);
    listen(
      (text) => {
        setHearing(false);
        setQuery(text);
        void runSearch(text);
      },
      (why) => {
        setHearing(false);
        if (why === "blocked") pushToast(tr("Allow the microphone to search by voice."), "warn");
        else if (why === "unavailable") pushToast(tr("Voice search is not available on this device."), "warn");
      }
    );
  }

  async function handleDownload(track: Track) {
    setDownloadingId(track.id);
    if (await downloadOffline(track)) {
      setCachedIds((p) => ({ ...p, [track.id]: true }));
      pushToast(tr("Downloaded \"{title}\" offline", { title: track.title }), "success");
    } else {
      pushToast(tr("Download failed. Try again."), "warn");
    }
    setDownloadingId(null);
  }

  async function handleRemoveDownload(track: Track) {
    if (await removeOffline(track.id)) {
      setCachedIds((p) => ({ ...p, [track.id]: false }));
      pushToast(tr("Removed \"{title}\" from offline", { title: track.title }), "info");
    } else {
      pushToast(tr("Could not remove offline track."), "warn");
    }
  }

  // Playable without internet: files on this computer and saved downloads.
  // (Rows added by a later page have only their own flag.)
  // With several users the file may be someone else's: only your own list says
  // what you have downloaded.
  const mineOffline = usePlayerStore((s) => s.offlineTracks);
  const several = readRegistry().list.length > 1;
  const downloaded = (r: Track) =>
    several ? Boolean(mineOffline[r.id]) : (cachedIds[r.id] ?? Boolean(offlineFlags([r])[r.id]));
  const isOffline = (r: Track) => r.source === "local" || downloaded(r);

  const visibleResults = results.filter((r) => {
    const isCached = isOffline(r);
    if (offlineOnly && !isCached) return false;
    const dur = r.duration || 0;
    if (durationFilter === "unknown") return dur <= 0;
    if (durationFilter === "short") return dur > 0 && dur < 180;
    if (durationFilter === "medium") return dur >= 180 && dur <= 600;
    if (durationFilter === "long") return dur > 600;
    if (durationFilter === "downloaded") return isCached;
    return true;
  });

  return (
    <div style={{ maxWidth: "980px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "10px",
          marginBottom: "12px",
        }}
      >
        <div>
          <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.2rem)" }}>
            {tr("Search Music")}
          </h1>
          <p style={{ opacity: 0.75, fontSize: "0.9rem" }}>
            {tr("Stream on-demand without saving, or click Download to keep offline.")}
          </p>
        </div>

        <div style={{ display: "flex", gap: "6px" }}>
          <button
            onClick={() => setSourceMode("youtube")}
            className={`btn-glass ${sourceMode === "youtube" ? "btn-glass-active" : ""}`}
            style={tabPill}
          >
            YouTube Music
          </button>
          <button
            onClick={() => setSourceMode("archive")}
            className={`btn-glass ${sourceMode === "archive" ? "btn-glass-active" : ""}`}
            style={tabPill}
          >
            <Globe size={13} /> Internet Archive
          </button>
          {sourceMode === "archive" && (
            <button
              onClick={() => setSearch({ lossless: !lossless })}
              className={`btn-glass ${lossless ? "btn-glass-active" : ""}`}
              aria-pressed={lossless}
              style={tabPill}
              title={tr("Only show recordings with FLAC files")}
            >
              {tr("Lossless only")}
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSearch}
        style={{ display: "flex", gap: "10px", marginBottom: "14px" }}
      >
        <div
          className="liquid-glass-ios"
          style={{
            flex: 1,
            minWidth: 0,
            display: "flex",
            alignItems: "center",
            gap: "10px",
            padding: "0 14px",
            borderRadius: "14px",
          }}
        >
          <Search size={18} style={{ opacity: 0.75 }} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              sourceMode === "archive"
                ? tr("Search public-domain recordings...")
                : tr("Search any artist, song, or album...")
            }
            style={{
              flex: 1,
              minWidth: 0,
              background: "transparent",
              border: "none",
              outline: "none",
              color: "white",
              padding: "13px 0",
              fontSize: "0.95rem",
            }}
          />
          {voiceSupported() && (
            <button
              type="button"
              className={`voice-button ${hearing ? "voice-button-on" : ""}`}
              aria-label={tr("Search by voice")}
              title={tr("Search by voice")}
              aria-pressed={hearing}
              onClick={speak}
            >
              <Mic size={18} />
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: "0 22px",
            borderRadius: "14px",
            border: "none",
            background: "#ffffff",
            color: "#0a0a0f",
            fontWeight: 700,
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          {loading ? <Loader2 size={17} className="spin" /> : tr("Search")}
        </button>
      </form>

      {!loading && query.trim() !== asked && <LibraryMatches query={query} />}

      {!results.length && !loading && recentSearches.length > 0 && (
        <section style={{ marginBottom: "16px" }} aria-label={tr("Recent searches")}>
          <div className="eyebrow" style={{ marginBottom: "8px" }}>{tr("Recent searches")}</div>
          <div className="pill-row">
            {recentSearches.map((q) => (
              <button
                key={q}
                className="btn-glass pill"
                onClick={() => {
                  setQuery(q);
                  void runSearch(q);
                }}
              >
                <Search size={13} /> {q}
              </button>
            ))}
            <button className="btn-glass pill" onClick={() => usePlayerStore.getState().clearSearches()}>
              {tr("Clear")}
            </button>
          </div>
        </section>
      )}

      {!results.length && !loading && !offlineOnly && sourceMode === "youtube" && <MoodTiles />}

      {results.length > 0 && (
        <div
          style={{
            display: "flex",
            gap: "6px",
            flexWrap: "wrap",
            marginBottom: "16px",
          }}
        >
          {[
            { id: "all", label: tr("All Results") },
            { id: "short", label: tr("< 3 min") },
            { id: "medium", label: tr("3–10 min") },
            { id: "long", label: tr("> 10 min") },
            { id: "unknown", label: tr("Unknown duration") },
            { id: "downloaded", label: tr("Downloaded Only") },
          ].map((f) => (
            <button
              key={f.id}
              onClick={() => setDurationFilter(f.id as DurationFilter)}
              className={`btn-glass ${
                durationFilter === f.id ? "btn-glass-active" : ""
              }`}
              style={tabPill}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}

      {error && (
        <div
          style={{
            padding: "12px 16px",
            borderRadius: "12px",
            background: "rgba(255,60,80,0.2)",
            border: "1px solid rgba(255,80,100,0.4)",
            marginBottom: "16px",
            fontSize: "0.85rem",
          }}
        >
          {said(error)}
        </div>
      )}

      {loading && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            opacity: 0.82,
          }}
        >
          <Disc3 size={18} className="spin" />
          {tr("Searching...")}
        </div>
      )}

      <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
        {visibleResults.map((track, index) => {
          const isFav = favorites.includes(track.id);
          const isCached = downloaded(track);
          const mins = track.duration ? Math.floor(track.duration / 60) : 0;
          const secs = track.duration ? Math.floor(track.duration % 60) : 0;
          return (
            <div
              key={track.id}
              className="glass-panel search-row"
              {...songMenu(track)}
              {...rowSwipe(track)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "12px",
                padding: "10px 14px",
                borderRadius: "14px",
                border: "1px solid rgba(255,255,255,0.12)",
                animationDelay: `${(index % 20) * 25}ms`,
              }}
            >
              <img
                loading="lazy"
                decoding="async"
                src={track.coverUrl}
                alt={track.title}
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: 10,
                  objectFit: "cover",
                  flexShrink: 0,
                }}
              />
              {/* Tapping the song plays it. */}
              <div
                style={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                onClick={() => {
                  void audioEngine.unlock();
                  playTrackNow(track);
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "0.95rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {track.title}
                </div>
                <div style={{ opacity: 0.75, fontSize: "0.82rem" }}>
                  <ArtistLink artist={track.artist} /> <Quality value={track.quality} /> ·{" "}
                  {track.source === "local"
                    ? tr("On this computer")
                    : isCached
                    ? tr("Downloaded Offline")
                    : tr("Online Stream")}
                  {track.duration
                    ? ` · ${mins}:${secs.toString().padStart(2, "0")}`
                    : ""}
                </div>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  flexWrap: "wrap",
                  justifyContent: "flex-end",
                }}
              >
                <button
                  aria-label={tr("Play")}
                  onClick={() => {
                    void audioEngine.unlock();
                    playTrackNow(track);
                  }}
                  style={actionPillPrimary}
                >
                  <Play size={14} fill="#0a0a0f" /> <span className="play-word">{tr("Play")}</span>
                </button>

                <button
                  onClick={() => {
                    void audioEngine.unlock();
                    replaceQueueAndPlay(
                      [track, ...visibleResults.filter((r) => r.id !== track.id)],
                      0
                    );
                  }}
                  className="btn-glass row-extra"
                  style={actionIconBtn}
                  aria-label={tr("Play all results starting here")}
                  title={tr("Play all results starting here")}
                >
                  <ListMusic size={15} />
                </button>

                <button
                  onClick={() => {
                    playNext(track);
                    pushToast(tr("Will play next"), "info");
                  }}
                  className="btn-glass row-extra"
                  style={actionIconBtn}
                  aria-label={tr("Play next")}
                  title={tr("Play next")}
                >
                  <ListEnd size={15} />
                </button>

                <button
                  onClick={() => {
                    addToQueue(track);
                    pushToast(tr("Added to queue"), "success");
                  }}
                  className="btn-glass row-extra"
                  style={actionIconBtn}
                  aria-label={tr("Add to queue")}
                  title={tr("Add to queue")}
                >
                  <ListPlus size={15} />
                </button>

                <button
                  onClick={() => setPickerTrack(track)}
                  className="btn-glass row-extra"
                  style={actionIconBtn}
                  aria-label={tr("Add to playlist")}
                  title={tr("Add to playlist")}
                >
                  <Plus size={15} />
                </button>

                <button
                  onClick={() => toggleFavorite(track)}
                  className={`btn-glass row-extra ${isFav ? "btn-glass-active" : ""}`}
                  style={{
                    ...actionIconBtn,
                    color: isFav ? "#ff6b9d" : "#ffffff",
                  }}
                  aria-label={tr("Favorite")}
                  title={tr("Favorite")}
                >
                  <Heart size={15} fill={isFav ? "#ff6b9d" : "none"} />
                </button>

                {track.source === "youtube" &&
                  (isCached ? (
                    <ConfirmButton
                      onConfirm={() => handleRemoveDownload(track)}
                      confirmLabel={tr("Remove?")}
                      className="btn-glass"
                      style={{ ...actionIconBtn, color: "#6ee7b7" }}
                      aria-label={tr("Remove offline download")}
                      title={tr("Remove offline download")}
                    >
                      <Trash2 size={15} />
                    </ConfirmButton>
                  ) : (
                    <button
                      onClick={() => handleDownload(track)}
                      disabled={downloadingId === track.id}
                      // On the narrowest phones it lives in the song's menu only.
                      className="btn-glass row-download"
                      style={actionIconBtn}
                      aria-label={tr("Download offline")}
                      title={tr("Download offline")}
                    >
                      {downloadingId === track.id ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <Download size={15} />
                      )}
                    </button>
                  ))}
                <MoreButton track={track} />
              </div>
            </div>
          );
        })}
      </div>

      {results.length > 0 && !loading && (
        <div ref={end} className="search-end" aria-live="polite">
          {more === "loading" ? (
            <>
              <Disc3 size={18} className="spin" /> {tr("Loading more...")}
            </>
          ) : next ? (
            <button className="btn-glass pill" onClick={() => void loadMore()}>
              {more === "failed" ? tr("Could not load more. Try again") : tr("Load more results")}
            </button>
          ) : (
            <span>{trn(results.length, "That is all {n} result.", "That is all {n} results.")}</span>
          )}
        </div>
      )}

      {pickerTrack && (
        <PlaylistPickerModal
          track={pickerTrack}
          onClose={() => setPickerTrack(null)}
        />
      )}
    </div>
  );
}

const actionPillPrimary: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "6px 12px",
  borderRadius: "999px",
  border: "none",
  background: "#ffffff",
  color: "#0a0a0f",
  fontWeight: 700,
  fontSize: "0.78rem",
  cursor: "pointer",
};

const actionIconBtn: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 10,
  padding: 0,
  flexShrink: 0,
};

const tabPill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "7px 12px",
  borderRadius: "999px",
  fontSize: "0.78rem",
  fontWeight: 600,
};