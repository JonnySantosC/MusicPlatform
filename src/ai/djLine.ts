import type { Track } from "../store/player";
import { dayName, dayPart } from "../store/library";
import { artistName } from "../store/blocking";
import { tr, said } from "../i18n";

/** What the DJ says before a song, based only on your own listening. */
export function djLine(track: Track, facts: { plays: number; liked: boolean; first: boolean; now: number }) {
  const artist = said(artistName(track.artist));
  const song = tr("{title} by {artist}", { title: track.title.replace(/\s*[([].*?[)\]]/g, ""), artist });
  if (facts.first) {
    return tr("Hey, it's your {when}. I'm your Monkey DJ. Starting with {song}.", { when: dayName(facts.now, dayPart(facts.now)), song });
  }
  if (facts.plays >= 4) return tr("You keep coming back to this one. {song}.", { song });
  if (facts.liked) return tr("Here's one of your favourites. {song}.", { song });
  if (facts.plays === 0) return tr("Something new for you. {song}.", { song });
  return tr("Up next, {song}.", { song });
}
