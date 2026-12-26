// The lock screen, headset buttons and a car's display (the Media Session API).
import { IOS } from "../platform";
import { onLyricLine, shownAs } from "../nowShowing";
import type { Track } from "../store/player";

/** What a press on one of those does. */
export interface Controls {
  play: () => void;
  pause: () => void;
  previous: () => void;
  next: () => void;
  seek: (seconds: number) => void;
  skip: (seconds: number) => void;
}

export class LockScreen {
  private controls: Controls;
  private labelled: Track | null = null;
  private skipHandlers: boolean | null = null;

  constructor(controls: Controls) {
    this.controls = controls;
    // The words on the lock screen follow the line being sung.
    onLyricLine(() => {
      if (this.labelled) this.label(this.labelled);
    });
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => controls.play());
      navigator.mediaSession.setActionHandler("pause", () => controls.pause());
      navigator.mediaSession.setActionHandler("previoustrack", () => controls.previous());
      navigator.mediaSession.setActionHandler("nexttrack", () => controls.next());
      this.setSkipHandlers(false);
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") controls.seek(d.seekTime);
      });
    } catch {}
    // Some headsets and cars say "stop". Not every browser knows the word.
    try {
      navigator.mediaSession.setActionHandler("stop", () => controls.pause());
    } catch {}
  }

  /** Says what is playing. */
  label(track: Track) {
    this.labelled = track;
    this.setSkipHandlers(track.source === "podcast");
    if (!("mediaSession" in navigator)) return;
    try {
      const cover = track.coverUrl.startsWith("http")
        ? track.coverUrl
        : new URL(track.coverUrl, window.location.origin).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        ...shownAs(track),
        album: "Monkey Music",
        artwork: [{ src: cover, sizes: "512x512" }],
      });
    } catch {}
  }

  playing(isPlaying: boolean) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {}
  }

  position(duration: number, playbackRate: number, position: number) {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setPositionState({ duration, playbackRate, position: Math.min(position, duration) });
    } catch {}
  }

  /**
   * Episodes and books get back 15 / on 30 buttons. Songs get 10 s buttons,
   * except on iOS, where they would replace Previous and Next.
   */
  private setSkipHandlers(spoken: boolean) {
    if (!("mediaSession" in navigator) || this.skipHandlers === spoken) return;
    this.skipHandlers = spoken;
    const wanted = spoken || !IOS;
    const jump = (by: number) => (d: MediaSessionActionDetails) =>
      this.controls.skip(Math.sign(by) * (d.seekOffset || Math.abs(by)));
    try {
      navigator.mediaSession.setActionHandler("seekbackward", wanted ? jump(spoken ? -15 : -10) : null);
      navigator.mediaSession.setActionHandler("seekforward", wanted ? jump(spoken ? 30 : 10) : null);
    } catch {}
  }
}
