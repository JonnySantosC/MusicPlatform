// The phone's view of the computer: what is playing there, and its buttons.
import { useEffect, useState } from "react";
import { Monitor, Pause, Play, Send, SkipBack, SkipForward, Smartphone, Volume2 } from "lucide-react";
import { order, playHere, playThere } from "../connect";
import { usePlayerStore, type Track } from "../store/player";
import { useUiStore, type RemotePlayer } from "../store/ui";
import { artistName } from "../store/blocking";
import { formatTime } from "../utils/time";
import { lyricIndexAt, useLyrics } from "../lyrics";
import { Modal } from "./Modal";
import { tr } from "../i18n";

export function RemotePanel() {
  const open = useUiStore((s) => s.remoteOpen);
  const remote = useUiStore((s) => s.remote);
  if (!open || !remote) return null;
  return (
    <Modal title={tr("Your computer")} icon={<Monitor size={20} />} onClose={() => useUiStore.getState().setRemoteOpen(false)}>
      {remote.player ? (
        <Controls player={remote.player} />
      ) : (
        <p className="remote-note">{tr("Monkey Music is not open on your computer. Open it there and this fills in by itself.")}</p>
      )}
    </Modal>
  );
}

/** A slider that follows along until it is held, and reports when let go. */
function Slider({ label, value, max, step, onSet }: { label: string; value: number; max: number; step: number; onSet: (v: number) => void }) {
  const [held, setHeld] = useState<number | null>(null);
  const commit = () => {
    if (held === null) return;
    setHeld(null);
    onSet(held);
  };
  return (
    <input
      type="range"
      aria-label={label}
      min={0}
      max={max}
      step={step}
      value={held ?? Math.min(value, max)}
      onChange={(e) => setHeld(Number(e.target.value))}
      onPointerUp={commit}
      // The finger was taken for a scroll: leave the computer as it was.
      onPointerCancel={() => setHeld(null)}
      onKeyUp={commit}
      onBlur={commit}
    />
  );
}

/** The computer's clock, moved on between one piece of news and the next. */
function useRemotePosition({ position, playing, rate, duration, heard }: RemotePlayer) {
  const [now, setNow] = useState(heard);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [playing]);
  const at = position + (playing ? (Math.max(0, now - heard) / 1000) * rate : 0);
  return duration > 0 ? Math.min(duration, at) : at;
}

/** The words around this moment of the computer's song. */
function RemoteLyrics({ song, position }: { song: Track; position: number }) {
  const lyrics = useLyrics(song);
  if (!lyrics.trusted) return null;
  const active = lyricIndexAt(lyrics.lines, position, lyrics.offset);
  const lines = [active, active + 1, active + 2].map((i) => ({ i, line: lyrics.lines[i] }));
  return (
    <div className="remote-lyrics" role="group" aria-label={tr("Lyrics")}>
      {lines.map(({ i, line }) =>
        line ? (
          <p key={i} aria-current={i === active || undefined}>
            {line.until !== undefined ? "• • •" : line.text}
          </p>
        ) : null
      )}
    </div>
  );
}

function Controls({ player }: { player: RemotePlayer }) {
  const mine = usePlayerStore((s) => s.tracks[s.currentIndex] ?? null);
  const { song, queue = [] } = player;
  const live = song?.source === "radio";
  const position = useRemotePosition(player);

  return (
    <div className="remote">
      {song ? (
        <div className="remote-song">
          <img src={song.coverUrl} alt="" />
          <div style={{ minWidth: 0 }}>
            <strong className="ellipsis">{song.title}</strong>
            <span className="ellipsis">{artistName(song.artist)}</span>
          </div>
        </div>
      ) : (
        <p className="remote-note">{tr("Nothing is playing on your computer.")}</p>
      )}

      {!player.ready && (
        <p className="remote-note" role="status">
          {tr("Click once anywhere in Monkey Music on the computer, so your phone can start the music.")}
        </p>
      )}

      {song && !live && (
        <div className="remote-row">
          <span>{formatTime(position)}</span>
          <Slider label={tr("Seek on the computer")} value={position} max={player.duration || 1} step={1} onSet={(value) => void order({ type: "seek", value })} />
          <span>{formatTime(player.duration)}</span>
        </div>
      )}

      {song && (
        <>
          <div className="remote-transport">
            <button className="btn-glass" aria-label={tr("Previous on the computer")} onClick={() => void order({ type: "prev" })}>
              <SkipBack size={20} />
            </button>
            <button
              className="remote-play"
              aria-label={player.playing ? tr("Pause the computer") : tr("Play on the computer")}
              onClick={() => void order({ type: player.playing ? "pause" : "play" })}
            >
              {player.playing ? <Pause size={24} fill="#0a0a0f" /> : <Play size={24} fill="#0a0a0f" />}
            </button>
            <button className="btn-glass" aria-label={tr("Next on the computer")} onClick={() => void order({ type: "next" })}>
              <SkipForward size={20} />
            </button>
          </div>

          <div className="remote-row">
            <Volume2 size={16} aria-hidden="true" />
            <Slider label={tr("Computer volume")} value={player.volume} max={1} step={0.02} onSet={(value) => void order({ type: "volume", value })} />
          </div>
        </>
      )}

      <div className="remote-move">
        <button className="btn-glass pill" disabled={!song} onClick={playHere}>
          <Smartphone size={15} /> {tr("Play here instead")}
        </button>
        <button
          className="btn-glass pill"
          disabled={!mine}
          onClick={() => mine && void playThere(mine, usePlayerStore.getState().progress)}
        >
          <Send size={15} /> {tr("Send this phone's song there")}
        </button>
      </div>

      {song && !live && <RemoteLyrics key={song.id} song={song} position={position} />}

      {queue.length > 0 && (
        <section aria-label={tr("Queue on the computer")}>
          <div className="eyebrow" style={{ marginBottom: "6px" }}>{tr("In the queue")}</div>
          <ul className="remote-queue">
            {queue.map((entry) => (
              <li key={entry.id}>
                <button className="btn-glass" onClick={() => void order({ type: "jump", id: entry.id })}>
                  <strong className="ellipsis">{entry.title}</strong>
                  <span className="ellipsis">{artistName(entry.artist)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** On Home: what the computer is playing while this phone is quiet. */
export function RemoteCard() {
  const player = useUiStore((s) => s.remote?.player);
  const playingHere = usePlayerStore((s) => s.isPlaying);
  if (!player?.playing || !player.song || playingHere) return null;
  return (
    <button className="btn-glass remote-card" onClick={() => useUiStore.getState().setRemoteOpen(true)}>
      <Monitor size={20} aria-hidden="true" />
      <span style={{ minWidth: 0, flex: 1 }}>
        <small>{tr("Playing on your computer")}</small>
        <strong className="ellipsis">
          {player.song.title} · {artistName(player.song.artist)}
        </strong>
      </span>
      <span className="pill pill-primary">{tr("Control")}</span>
    </button>
  );
}
