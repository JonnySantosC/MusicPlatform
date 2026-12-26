// Downloads that are spoken rather than sung: audiobook chapters and podcast
// episodes. They are kept and listed apart from the music.
export const isChapter = (track: { id: string }) => track.id.startsWith("book-");
export const isEpisode = (track: { id: string }) => track.id.startsWith("pod-");
export const isSpoken = (track: { id: string }) => isChapter(track) || isEpisode(track);
