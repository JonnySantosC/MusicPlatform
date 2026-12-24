import { fetchRadio } from "../radio";
import { useEffect, useMemo, useState } from "react";
import {
  Headphones,
  Music2,
  Mic2,
  Flame,
  Trophy,
  TrendingUp,
  TrendingDown,
  Play,
  Radio,
  Loader2,
  Sparkles,
  Clock,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { ArtistLink } from "./SongActions";

function hourLabel(h: number) {
  const h12 = (h % 12) || 12;
  const ampm = h < 12 ? "AM" : "PM";
  return `${h12} ${ampm}`;
}
import { milestones } from "../milestones";
import { Milestones } from "./Milestones";
import { tr, trn, locale } from "../i18n";

function localDayKey(at: number) {
  const d = new Date(at);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export function StatsView() {
  const {
    playCounts,
    playHistory,
    favorites,
    tracks,
    favoriteTracks,
    playlists,
    recentlyPlayed,
    playTrackNow,
  } = usePlayerStore(
    useShallow((s) => ({
      playCounts: s.playCounts,
      playHistory: s.playHistory,
      favorites: s.favorites,
      tracks: s.tracks,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      playTrackNow: s.playTrackNow,
    }))
  );

  const [radioArtist, setRadioArtist] = useState<string | null>(null);

  // "now" cannot be read during render (react-hooks/purity), so keep it in
  // state and refresh it once a minute — same pattern as the sleep timer.
  const [nowMs, setNowMs] = useState(0);
  useEffect(() => {
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Every Track object we know about, so we can show covers and replay
  // songs even when they are no longer in the current queue.
  const trackById = useMemo(() => {
    const map = new Map<string, Track>();
    for (const t of tracks) map.set(t.id, t);
    for (const t of favoriteTracks) map.set(t.id, t);
    for (const p of playlists) for (const t of p.tracks) map.set(t.id, t);
    for (const t of recentlyPlayed) map.set(t.id, t);
    return map;
  }, [tracks, favoriteTracks, playlists, recentlyPlayed]);

  const stats = useMemo(() => {
    const entries = Object.entries(playCounts);
    const totalPlays = entries.reduce((sum, [, v]) => sum + v.count, 0);

    const topTracks = entries
      .map(([id, v]) => ({
        id,
        count: v.count,
        title: v.title,
        artist: v.artist,
        track: trackById.get(id) ?? null,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const artistAgg = new Map<string, { plays: number; tracks: number }>();
    for (const [, v] of entries) {
      const cur = artistAgg.get(v.artist) ?? { plays: 0, tracks: 0 };
      cur.plays += v.count;
      cur.tracks += 1;
      artistAgg.set(v.artist, cur);
    }
    const topArtists = [...artistAgg.entries()]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.plays - a.plays)
      .slice(0, 5);

    const hourHistogram = new Array(24).fill(0) as number[];
    for (const h of playHistory) {
      hourHistogram[new Date(h.at).getHours()] += 1;
    }
    let peakHour = -1;
    for (let h = 0; playHistory.length && h < 24; h++) {
      if (peakHour < 0 || hourHistogram[h] > hourHistogram[peakHour]) peakHour = h;
    }

    const daySet = new Set(playHistory.map((h) => localDayKey(h.at)));
    let streak = 0;
    if (nowMs > 0) {
      const cursor = new Date(nowMs);
      if (!daySet.has(localDayKey(cursor.getTime()))) {
        cursor.setDate(cursor.getDate() - 1);
      }
      while (daySet.has(localDayKey(cursor.getTime()))) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      }
    }

    const week = 7 * 24 * 60 * 60 * 1000;
    const thisWeek =
      nowMs > 0 ? playHistory.filter((h) => h.at >= nowMs - week).length : 0;
    const lastWeek =
      nowMs > 0
        ? playHistory.filter(
            (h) => h.at >= nowMs - 2 * week && h.at < nowMs - week
          ).length
        : 0;

    // All time: songs whose length is not known count as an average one.
    const lengths = entries.map(([id]) => trackById.get(id)?.duration ?? 0).filter((d) => d > 0);
    const usual = lengths.length ? lengths.reduce((a, b) => a + b, 0) / lengths.length : 210;
    const seconds = entries.reduce((sum, [id, v]) => sum + v.count * (trackById.get(id)?.duration || usual), 0);
    const since = playHistory.reduce((first, h) => Math.min(first, h.at), Infinity);

    return {
      minutes: Math.round(seconds / 60),
      since: Number.isFinite(since) ? since : null,
      totalPlays,
      uniqueTracks: entries.length,
      topTracks,
      topArtists,
      hourHistogram,
      peakHour,
      streak,
      thisWeek,
      lastWeek,
    };
  }, [playCounts, playHistory, trackById, nowMs]);

  async function playArtistRadio(artist: string) {
    if (radioArtist) return;
    setRadioArtist(artist);
    try {
      void audioEngine.unlock();
      const results = await fetchRadio(artist);
      if (!usePlayerStore.getState().playMix(results)) throw new Error(tr("nothing left"));
      pushToast(tr("{artist} radio mix loaded", { artist }), "success");
    } catch {
      pushToast(tr("Could not start a {artist} mix. Try again.", { artist }), "warn");
    } finally {
      setRadioArtist(null);
    }
  }

  const trendUp =
    stats.thisWeek > 0 && stats.thisWeek >= stats.lastWeek;
  const trendPct =
    stats.lastWeek > 0
      ? Math.round(((stats.thisWeek - stats.lastWeek) / stats.lastWeek) * 100)
      : null;

  if (stats.totalPlays === 0) {
    return (
      <section
        style={{
          maxWidth: "720px",
          display: "flex",
          flexDirection: "column",
          gap: "14px",
        }}
      >
        <header>
          <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.6rem)", marginBottom: "6px" }}>
            {tr("Your Sound")}
          </h1>
          <p style={{ opacity: 0.8, fontSize: "0.94rem" }}>
            {tr("Your listening story — top tracks, top artists, listening hours and streaks. Everything is computed on your device from your own play history.")}
          </p>
        </header>
        <div
          className="glass-panel"
          style={{
            borderRadius: "18px",
            padding: "clamp(20px, 3vw, 36px)",
            textAlign: "center",
          }}
        >
          <Sparkles size={30} style={{ opacity: 0.85, marginBottom: "10px" }} />
          <h2 style={{ fontSize: "1.15rem", marginBottom: "6px" }}>
            {tr("No listening data yet")}
          </h2>
          <p style={{ opacity: 0.78, fontSize: "0.9rem" }}>
            {tr("Play a few tracks and come back — your top songs, favorite artists, peak listening hours and day streak will appear here automatically.")}
          </p>
        </div>
      </section>
    );
  }

  const maxHour = Math.max(1, ...stats.hourHistogram);

  return (
    <section
      style={{
        maxWidth: "980px",
        display: "flex",
        flexDirection: "column",
        gap: "clamp(16px, 2vh, 26px)",
      }}
    >
      <header>
        <h1
          style={{
            fontSize: "clamp(1.6rem, 2.2vw, 2.6rem)",
            marginBottom: "6px",
          }}
        >
          {tr("Your Sound")}
        </h1>
        <p style={{ opacity: 0.8, fontSize: "0.94rem" }}>
          {tr("Your listening story — all computed locally from your own history. Nothing leaves this device.")}
        </p>
      </header>

      {/* Headline stat cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          gap: "12px",
        }}
      >
        {[
          {
            icon: Headphones,
            label: tr("Total Plays"),
            value: String(stats.totalPlays),
            sub: tr("{thisWeek} this week", { thisWeek: stats.thisWeek }),
          },
          {
            icon: Music2,
            label: tr("Unique Tracks"),
            value: String(stats.uniqueTracks),
            sub: tr("{n} liked", { n: favorites.length }),
          },
          {
            icon: Mic2,
            label: tr("Top Artist"),
            value: stats.topArtists[0]?.name ?? "—",
            sub: stats.topArtists[0]
              ? tr("{plays} plays", { plays: stats.topArtists[0].plays })
              : tr("No data"),
          },
          {
            icon: Clock,
            label: tr("Time Listened"),
            value: stats.minutes < 60 ? tr("{n} min", { n: stats.minutes }) : tr("{n} hr", { n: Math.round(stats.minutes / 60) }),
            sub: stats.since ? tr("about, since {date}", { date: new Date(stats.since).toLocaleDateString(locale(), { month: "short", day: "numeric" }) }) : tr("about, all time"),
          },
          {
            icon: Flame,
            label: tr("Day Streak"),
            value: stats.streak > 0 ? `${stats.streak}d` : "—",
            sub: stats.streak > 0 ? tr("Keep it going") : tr("Play today to start one"),
          },
        ].map((card) => (
          <div
            key={card.label}
            className="glass-panel"
            style={{
              borderRadius: "16px",
              padding: "16px 14px",
              display: "flex",
              flexDirection: "column",
              gap: "6px",
              minWidth: 0,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "7px",
                fontSize: "0.72rem",
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                opacity: 0.72,
                fontWeight: 700,
              }}
            >
              <card.icon size={14} /> {card.label}
            </div>
            <div
              style={{
                fontSize: "clamp(1.15rem, 1.6vw, 1.6rem)",
                fontWeight: 800,
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {card.value}
            </div>
            <div style={{ fontSize: "0.74rem", opacity: 0.7 }}>{card.sub}</div>
          </div>
        ))}
      </div>

      <Milestones list={milestones(playCounts, playHistory.map((h) => h.at), stats.minutes)} />

      {/* Weekly trend */}
      <div
        className="glass-panel"
        style={{
          borderRadius: "16px",
          padding: "14px 16px",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            color: trendUp ? "#6ee7b7" : "#fca5a5",
          }}
        >
          {trendUp ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
          <span style={{ fontWeight: 800, fontSize: "1rem" }}>
            {trendPct !== null
              ? `${trendPct >= 0 ? "+" : ""}${trendPct}%`
              : tr("New")}
          </span>
        </div>
        <div style={{ fontSize: "0.88rem", opacity: 0.85 }}>
          {tr("{now} plays this week vs {before} last week —", { now: stats.thisWeek, before: stats.lastWeek })}{" "}
          {trendUp ? tr("you are on a roll") : tr("spin something and turn it around")}
        </div>
      </div>

      {/* Listening clock */}
      <div
        className="glass-panel"
        style={{ borderRadius: "16px", padding: "16px", display: "flex", flexDirection: "column", gap: "12px" }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            flexWrap: "wrap",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 700,
            }}
          >
            <Clock size={16} /> {tr("When You Listen")}
          </div>
          {stats.peakHour >= 0 && (
            <div
              style={{
                fontSize: "0.78rem",
                padding: "4px 10px",
                borderRadius: "999px",
                background: "rgba(110,231,183,0.16)",
                color: "#6ee7b7",
                fontWeight: 700,
              }}
            >
              {tr("Peak hour:")} {hourLabel(stats.peakHour)}
            </div>
          )}
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "flex-end",
            gap: "3px",
            height: "88px",
          }}
        >
          {stats.hourHistogram.map((count, h) => {
            const pct = Math.round((count / maxHour) * 100);
            const isPeak = h === stats.peakHour;
            return (
              <div
                key={h}
                title={tr("{value} — {count} plays", { value: hourLabel(h), count })}
                style={{
                  flex: 1,
                  height: `${Math.max(4, pct)}%`,
                  borderRadius: "4px 4px 2px 2px",
                  background: isPeak
                    ? "linear-gradient(180deg, #6ee7b7 0%, #22d3ee 100%)"
                    : "rgba(255,255,255,0.22)",
                  transition: "height 240ms ease",
                }}
              />
            );
          })}
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "0.68rem",
            opacity: 0.6,
          }}
        >
          <span>{tr("12 AM")}</span>
          <span>{tr("6 AM")}</span>
          <span>{tr("12 PM")}</span>
          <span>{tr("6 PM")}</span>
          <span>{tr("11 PM")}</span>
        </div>
      </div>

      {/* Top tracks + top artists */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns:
            "repeat(auto-fit, minmax(min(100%, 320px), 1fr))",
          gap: "14px",
        }}
      >
        <div
          className="glass-panel"
          style={{
            borderRadius: "16px",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 700,
            }}
          >
            <Trophy size={16} /> {tr("Top Tracks")}
          </div>
          {stats.topTracks.map((t, i) => (
            <div
              key={t.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "8px",
                borderRadius: "12px",
                background:
                  i === 0 ? "rgba(255,255,255,0.13)" : "rgba(0,0,0,0.2)",
                border:
                  i === 0
                    ? "1px solid rgba(255,255,255,0.35)"
                    : "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <span
                style={{
                  width: 22,
                  textAlign: "center",
                  fontWeight: 800,
                  opacity: 0.75,
                  flexShrink: 0,
                }}
              >
                {i + 1}
              </span>
              {t.track?.coverUrl ? (
                <img
                  src={t.track.coverUrl}
                  alt=""
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 9,
                    objectFit: "cover",
                    flexShrink: 0,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 9,
                    background: "rgba(255,255,255,0.1)",
                    display: "grid",
                    placeItems: "center",
                    flexShrink: 0,
                  }}
                >
                  <Music2 size={16} />
                </div>
              )}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "0.84rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {t.title}
                </div>
                <div
                  style={{
                    fontSize: "0.74rem",
                    opacity: 0.7,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {t.artist}
                </div>
              </div>
              <span
                style={{
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  padding: "3px 8px",
                  borderRadius: "999px",
                  background: "rgba(255,255,255,0.12)",
                  flexShrink: 0,
                }}
              >
                {t.count}×
              </span>
              {t.track && (
                <button
                  onClick={() => {
                    void audioEngine.unlock();
                    playTrackNow(t.track as Track);
                  }}
                  className="btn-glass"
                  aria-label={tr("Play {title}", { title: t.title })}
                  title={tr("Play")}
                  style={{ width: 30, height: 30, borderRadius: 8, flexShrink: 0 }}
                >
                  <Play size={13} />
                </button>
              )}
            </div>
          ))}
        </div>

        <div
          className="glass-panel"
          style={{
            borderRadius: "16px",
            padding: "16px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            minWidth: 0,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontWeight: 700,
            }}
          >
            <Mic2 size={16} /> {tr("Top Artists")}
          </div>
          {stats.topArtists.map((a, i) => (
            <div
              key={a.name}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                padding: "10px 8px",
                borderRadius: "12px",
                background:
                  i === 0 ? "rgba(255,255,255,0.13)" : "rgba(0,0,0,0.2)",
                border:
                  i === 0
                    ? "1px solid rgba(255,255,255,0.35)"
                    : "1px solid rgba(255,255,255,0.07)",
              }}
            >
              <span
                style={{
                  width: 22,
                  textAlign: "center",
                  fontWeight: 800,
                  opacity: 0.75,
                  flexShrink: 0,
                }}
              >
                {i + 1}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: "0.86rem",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  <ArtistLink artist={a.name} />
                </div>
                <div style={{ fontSize: "0.74rem", opacity: 0.7 }}>
                  {trn(a.plays, "{n} play", "{n} plays")} · {trn(a.tracks, "{n} song", "{n} songs")}
                </div>
              </div>
              <button
                onClick={() => void playArtistRadio(a.name)}
                disabled={radioArtist !== null}
                className="btn-glass"
                aria-label={tr("Play {name} radio mix", { name: a.name })}
                title={tr("Start artist radio mix")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "5px 10px",
                  borderRadius: "999px",
                  fontSize: "0.7rem",
                  fontWeight: 700,
                  flexShrink: 0,
                }}
              >
                {radioArtist === a.name ? (
                  <Loader2 size={13} className="spin" />
                ) : (
                  <Radio size={13} />
                )}
                {tr("Radio")}
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}