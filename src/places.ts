// "Jump back in": the last things you played from. And the albums and artists
// you keep, which the same lists describe.

export type PlaceType = "playlist" | "liked" | "album" | "artist" | "mood";

export interface Place {
  type: PlaceType;
  id: string;
  name: string;
  cover?: string;
}

export const MOST_PLACES = 8;

/** The newest first, each once. */
export const withPlace = (places: Place[], place: Place): Place[] =>
  [place, ...places.filter((p) => p.type !== place.type || p.id !== place.id)].slice(0, MOST_PLACES);
