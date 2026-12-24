// "Fans also like" on an artist's page: who turns up in a mix of similar music.
import { useEffect, useState } from "react";
import { usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { fetchRadio } from "../radio";
import { similarArtists } from "../suggestions";
import { onMobileData } from "../dataSaver";
import { useOnline } from "../useOnline";
import { tr } from "../i18n";

export function FansAlsoLike({ artist }: { artist: string }) {
  const online = useOnline();
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const blockedSongs = usePlayerStore((s) => s.blockedSongs);
  const blockedArtists = usePlayerStore((s) => s.blockedArtists);
  const [found, setFound] = useState<{ artist: string; songs: Track[] } | null>(null);
  // Extra browsing is left out on mobile data.
  const ask = online && !offlineOnly && !onMobileData();

  useEffect(() => {
    if (!ask) return;
    let stale = false;
    fetchRadio(`songs like ${artist}`).then(
      (songs) => !stale && setFound({ artist, songs }),
      // Nothing to show is not worth a message here.
      () => {}
    );
    return () => {
      stale = true;
    };
  }, [artist, ask]);

  const others = found?.artist === artist ? similarArtists(found.songs, artist, { blockedSongs, blockedArtists }) : [];
  if (!others.length) return null;

  return (
    <section aria-label={tr("Fans also like")}>
      <h2 className="section-title">{tr("Fans also like")}</h2>
      <div className="similar-artists">
        {others.map((other) => (
          <button key={other.name} className="btn-glass similar-artist" onClick={() => useUiStore.getState().openArtist(other.name)}>
            <img src={other.cover} alt="" loading="lazy" />
            <span className="ellipsis">{other.name}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
