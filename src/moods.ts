// The moods and genres on the Search page, and what counts as one song.
import type { Track } from "./store/player";
import { tr } from "./i18n";

export interface Mood {
  name: string;
  /** What is searched for. */
  query: string;
  /** Where its colour sits on the wheel. */
  hue: number;
}

export const MOODS: Mood[] = [
  { name: tr("Chill"), query: "chill vibes songs", hue: 190 },
  { name: tr("Feel Good"), query: "feel good happy hits", hue: 40 },
  { name: tr("Workout"), query: "workout motivation hits", hue: 10 },
  { name: tr("Focus"), query: "deep focus instrumental", hue: 225 },
  { name: tr("Party"), query: "party hits", hue: 310 },
  { name: tr("Romance"), query: "romantic love songs", hue: 345 },
  { name: tr("Sad Songs"), query: "sad songs", hue: 250 },
  { name: tr("Sleep"), query: "calm sleep music", hue: 265 },
  { name: tr("Road Trip"), query: "road trip songs", hue: 90 },
];

export const GENRES: Mood[] = [
  { name: tr("Pop"), query: "pop hits", hue: 320 },
  { name: "Hip-Hop", query: "hip hop hits", hue: 30 },
  { name: "R&B", query: "r&b hits", hue: 280 },
  { name: "Reggaeton", query: "reggaeton hits", hue: 140 },
  { name: tr("Latin Pop"), query: "latin pop exitos", hue: 15 },
  { name: "Bachata", query: "bachata exitos", hue: 355 },
  { name: "Salsa", query: "salsa exitos", hue: 50 },
  { name: "Rock", query: "rock classics", hue: 0 },
  { name: "Indie", query: "indie hits", hue: 165 },
  { name: tr("Electronic"), query: "electronic dance hits", hue: 205 },
  { name: "Country", query: "country hits", hue: 70 },
  { name: "Jazz", query: "jazz standards", hue: 45 },
  { name: tr("Classical"), query: "classical masterpieces", hue: 215 },
  { name: "K-Pop", query: "k-pop hits", hue: 295 },
  { name: "Afrobeats", query: "afrobeats hits", hue: 110 },
  { name: tr("Oldies"), query: "oldies 70s 80s hits", hue: 25 },
];

const NOT_ONE_SONG = /\b(mix|megamix|playlist|hours?|full album|compilation|nonstop|non-stop|enganchado)\b/i;

/** Single songs only: searches for a mood turn up hour-long mixes too. */
export const singleSongs = (results: Track[]) =>
  results.filter((t) => !NOT_ONE_SONG.test(t.title) && (!t.duration || (t.duration >= 60 && t.duration <= 600)));
