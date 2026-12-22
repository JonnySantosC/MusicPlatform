import type { Track } from "../store/player";
import { dayPart } from "../store/library";
import { artistName } from "../store/blocking";

/** What the DJ says before a song, based only on your own listening. */
export function djLine(track: Track, facts: { plays: number; liked: boolean; first: boolean; now: number }) {
  const artist = artistName(track.artist);
  const song = `${track.title.replace(/\s*[([].*?[)\]]/g, "")} by ${artist}`;
  if (facts.first) {
    const day = new Date(facts.now).toLocaleDateString("en-US", { weekday: "long" });
    return `Hey, it's your ${day} ${dayPart(facts.now)}. I'm your Aura DJ. Starting with ${song}.`;
  }
  if (facts.plays >= 4) return `You keep coming back to this one. ${song}.`;
  if (facts.liked) return `Here's one of your favourites. ${song}.`;
  if (facts.plays === 0) return `Something new for you. ${song}.`;
  return `Up next, ${song}.`;
}
