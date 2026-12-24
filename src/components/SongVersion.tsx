// Which upload plays for a music video: the song alone, or the video itself.
import { useEffect, useState } from "react";
import { Check, Loader2, Music2, Video } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { chooseSong, songAudioOf, songChoices, useSongAudio, type Choice } from "../songAudio";
import { Modal } from "./Modal";
import { formatTime } from "../utils/time";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

export function SongVersion() {
  const track = useUiStore((s) => s.songVersionFor);
  return track && <Choose key={track.id} track={track} />;
}

function Choose({ track }: { track: Track }) {
  const [choices, setChoices] = useState<Choice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const known = useSongAudio((s) => s.known[track.id]);
  // What the queue's copy plays now.
  const queued = usePlayerStore((s) => s.tracks.find((t) => t.id === track.id));
  const playing = queued && songAudioOf(queued);
  const close = () => useUiStore.getState().setSongVersionFor(null);

  useEffect(() => {
    let alive = true;
    songChoices(track).then(
      (found) => alive && setChoices(found),
      () => alive && setFailed(true),
    );
    return () => {
      alive = false;
    };
  }, [track]);

  const pick = async (found: Track | null) => {
    close();
    // The picture would be the video's again.
    if (found) useUiStore.getState().setVideoOn(false);
    await chooseSong(track, found);
    pushToast(found ? tr("Playing that version from now on.") : tr("Playing the video's own sound from now on."), "success");
  };

  return (
    <Modal title={tr("Song version")} icon={<Music2 size={20} />} onClose={close}>
      <p className="sheet-note">{tr("A music video can talk or pause where the song does not. Pick the upload that is just the song, and the lyrics line up.")}</p>
      <div className="sheet-list">
        {choices === null && !failed && (
          <div className="sheet-status" role="status">
            <Loader2 size={16} className="spin" /> {tr("Looking...")}
          </div>
        )}
        {failed && <div className="sheet-status">{tr("Could not look for other versions. Try again with a connection.")}</div>}
        {choices?.length === 0 && <div className="sheet-status">{tr("No other version was found.")}</div>}
        {choices?.map(({ track: found, fits }) => (
          <button key={found.id} type="button" className="btn-glass version-row" aria-pressed={playing === found.id} onClick={() => void pick(found)}>
            <span>
              <strong>{found.title}</strong>
              <small>
                {found.artist} · {formatTime(found.duration || 0)}
                {fits && <em>{tr("Fits the lyrics")}</em>}
              </small>
            </span>
            {playing === found.id && <Check size={16} />}
          </button>
        ))}
        {(playing || (known?.audio && !known.off)) && (
          <button type="button" className="btn-glass version-row" onClick={() => void pick(null)}>
            <span>
              <strong>{tr("The video's own sound")}</strong>
              <small>{tr("With any talking it has")}</small>
            </span>
            <Video size={16} />
          </button>
        )}
      </div>
    </Modal>
  );
}
