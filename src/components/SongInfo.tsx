// "Song info": who wrote, produced and played on it, from MusicBrainz.
import { useEffect, useState } from "react";
import { Info, Loader2 } from "lucide-react";
import { useUiStore } from "../store/ui";
import { artistName } from "../store/blocking";
import type { Track } from "../store/player";
import { Modal } from "./Modal";
import { SongHistory } from "./SongHistory";
import { tr, said } from "../i18n";

interface Credits {
  title: string;
  artists: string[];
  album: string | null;
  released: string | null;
  roles: { role: string; names: string[] }[];
  url: string;
}

export function SongInfo() {
  const track = useUiStore((s) => s.infoTrack);
  return track ? <Sheet key={track.id} track={track} /> : null;
}

function Sheet({ track }: { track: Track }) {
  const [state, setState] = useState<{ credits: Credits | null; error?: string } | null>(null);
  const close = () => useUiStore.getState().showInfo(null);

  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ title: track.title, artist: artistName(track.artist) });
    fetch(`/api/credits?${query}`, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || tr("Song details are unavailable."));
        setState({ credits: data.credits });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setState({ credits: null, error: err instanceof Error ? err.message : tr("Unavailable.") });
        }
      });
    return () => controller.abort();
  }, [track]);

  const credits = state?.credits;
  return (
    <Modal title={tr("Song info")} icon={<Info size={20} />} onClose={close}>
      <div>
        <strong>{track.title}</strong>
        <div style={{ opacity: 0.7 }}>{artistName(track.artist)}</div>
      </div>
      <SongHistory track={track} />
      {!state ? (
        <div className="sheet-status">
          <Loader2 size={15} className="spin" /> {tr("Looking it up...")}
        </div>
      ) : state.error ? (
        <div className="sheet-status">{said(state.error)}</div>
      ) : !credits ? (
        <div className="sheet-status">{tr("No credits found for this song.")}</div>
      ) : (
        <>
          <dl className="credits">
            {credits.album && (
              <>
                <dt>{tr("Album")}</dt>
                <dd>{credits.album}</dd>
              </>
            )}
            {credits.released && (
              <>
                <dt>{tr("Released")}</dt>
                <dd>{credits.released}</dd>
              </>
            )}
            <dt>{tr("Performed by")}</dt>
            <dd>{credits.artists.join(", ")}</dd>
            {credits.roles.map(({ role, names }) => (
              <div key={role} style={{ display: "contents" }}>
                <dt>{role}</dt>
                <dd>{names.join(", ")}</dd>
              </div>
            ))}
          </dl>
          <a className="sheet-note" href={credits.url} target="_blank" rel="noreferrer">
            {tr("From MusicBrainz")}
          </a>
        </>
      )}
    </Modal>
  );
}
