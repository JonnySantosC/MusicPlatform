// "Jump back in": one tap back to what was playing lately.
import { Disc3, Heart, ListMusic, Music, User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { GENRES, MOODS } from "../moods";
import type { Place } from "../places";
import { playMood } from "../playMood";
import { tr } from "../i18n";

const moodNamed = (name: string) => [...MOODS, ...GENRES].find((m) => m.name === name);

function open(place: Place) {
  const ui = useUiStore.getState();
  if (place.type === "playlist") return ui.openPlaylist(place.id);
  if (place.type === "album") return ui.openAlbum(place.id);
  if (place.type === "artist") return ui.openArtist(place.id);
  if (place.type === "liked") return ui.go("liked");
  const mood = moodNamed(place.id);
  if (mood) void playMood(mood);
}

export function JumpBackIn() {
  const places = usePlayerStore((s) => s.recentPlaces);
  // Names and pictures of playlists are read as they are now.
  const playlists = usePlayerStore(useShallow((s) => s.playlists));

  const tiles = places.flatMap((place) => {
    if (place.type === "playlist") {
      const list = playlists.find((p) => p.id === place.id);
      return list ? [{ place, name: list.name, cover: list.cover ?? list.tracks[0]?.coverUrl }] : [];
    }
    if (place.type === "mood" && !moodNamed(place.id)) return [];
    return [{ place, name: place.name, cover: place.cover }];
  });
  if (!tiles.length) return null;

  const icon = { playlist: ListMusic, album: Disc3, artist: User, liked: Heart, mood: Music };

  return (
    <section aria-label={tr("Jump back in")}>
      <div className="eyebrow" style={{ marginBottom: "8px" }}>{tr("Jump back in")}</div>
      <div className="jump-grid">
        {tiles.map(({ place, name, cover }) => {
          const Icon = icon[place.type];
          const mood = place.type === "mood" ? moodNamed(place.id) : undefined;
          return (
            <button key={`${place.type}:${place.id}`} className="btn-glass jump-tile" onClick={() => open(place)}>
              <span
                className={`pin-cover ${place.type === "artist" ? "pin-cover-round" : ""}`}
                style={mood ? { background: `hsl(${mood.hue} 70% 42% / 0.8)` } : undefined}
              >
                {cover ? <img src={cover} alt="" loading="lazy" /> : <Icon size={18} />}
              </span>
              <span className="jump-name">{name}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
