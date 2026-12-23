// The phone's view of the computer: what is playing there, and its buttons.
import { useState } from "react";
import { Monitor, Pause, Play, Send, SkipBack, SkipForward, Smartphone, Volume2 } from "lucide-react";
import { order, playHere, playThere } from "../connect";
import { usePlayerStore } from "../store/player";
import { useUiStore, type RemotePlayer } from "../store/ui";
import { artistName } from "../store/blocking";
import { formatTime } from "../utils/time";
import { Modal } from "./Modal";

export function RemotePanel() {
  const open = useUiStore((s) => s.remoteOpen);
  const remote = useUiStore((s) => s.remote);
  if (!open || !remote) return null;
  return (
    <Modal title="Your computer" icon={<Monitor size={20} />} onClose={() => useUiStore.getState().setRemoteOpen(false)}>
      {remote.player ? (
        <Controls player={remote.player} />
      ) : (
        <p className="remote-note">Aura is not open on your computer. Open it there and this fills in by itself.</p>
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
      onKeyUp={commit}
      onBlur={commit}
    />
  );
}

function Controls({ player }: { player: RemotePlayer }) {
  const mine = usePlayerStore((s) => s.tracks[s.currentIndex] ?? null);
  const { song } = player;
  const live = song?.source === "radio";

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
        <p className="remote-note">Nothing is playing on your computer.</p>
      )}

      {!player.ready && (
        <p className="remote-note" role="status">
          Click once anywhere in Aura on the computer, so your phone can start the music.
        </p>
      )}

      {song && !live && (
        <div className="remote-row">
          <span>{formatTime(player.position)}</span>
          <Slider label="Seek on the computer" value={player.position} max={player.duration || 1} step={1} onSet={(value) => void order({ type: "seek", value })} />
          <span>{formatTime(player.duration)}</span>
        </div>
      )}

      {song && (
        <>
          <div className="remote-transport">
            <button className="btn-glass" aria-label="Previous on the computer" onClick={() => void order({ type: "prev" })}>
              <SkipBack size={20} />
            </button>
            <button
              className="remote-play"
              aria-label={player.playing ? "Pause the computer" : "Play on the computer"}
              onClick={() => void order({ type: player.playing ? "pause" : "play" })}
            >
              {player.playing ? <Pause size={24} fill="#0a0a0f" /> : <Play size={24} fill="#0a0a0f" />}
            </button>
            <button className="btn-glass" aria-label="Next on the computer" onClick={() => void order({ type: "next" })}>
              <SkipForward size={20} />
            </button>
          </div>

          <div className="remote-row">
            <Volume2 size={16} aria-hidden="true" />
            <Slider label="Computer volume" value={player.volume} max={1} step={0.02} onSet={(value) => void order({ type: "volume", value })} />
          </div>
        </>
      )}

      <div className="remote-move">
        <button className="btn-glass pill" disabled={!song} onClick={playHere}>
          <Smartphone size={15} /> Play here instead
        </button>
        <button
          className="btn-glass pill"
          disabled={!mine}
          onClick={() => mine && void playThere(mine, usePlayerStore.getState().progress)}
        >
          <Send size={15} /> Send this phone's song there
        </button>
      </div>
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
        <small>Playing on your computer</small>
        <strong className="ellipsis">
          {player.song.title} · {artistName(player.song.artist)}
        </strong>
      </span>
      <span className="pill pill-primary">Control</span>
    </button>
  );
}
