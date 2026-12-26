// The song's video in the full-screen player. The sound stays with the song
// that is already playing; the silent picture is kept in step with it.

import { rateOf } from "../speed";
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { audioEngine } from "../audio/audioEngine";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { pushToast } from "../utils/toast";
import { onMobileData } from "../dataSaver";
import { tr } from "../i18n";

export function MusicVideo({ id, title }: { id: string; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    // How long the last jump took to arrive: the next one aims that far ahead.
    let asked = 0;
    let lead = 0;
    const arrived = () => {
      if (asked) lead = Math.min(3, (performance.now() - asked) / 1000);
      asked = 0;
    };
    el.addEventListener("seeked", arrived);
    const follow = () => {
      const { isPlaying, buffering } = usePlayerStore.getState();
      const playbackRate = rateOf(usePlayerStore.getState());
      const at = audioEngine.position();
      // A jump still on its way: asking again would only start it over.
      if (el.readyState < 1 || at === null || el.seeking) return;
      el.playbackRate = playbackRate;
      // A video can end a moment before its sound does.
      const target = Number.isFinite(el.duration) ? Math.min(at, el.duration - 0.05) : at;
      const run = isPlaying && !buffering && target === at;
      // While data is still arriving, a small gap is not worth throwing it away.
      const slack = el.readyState < 3 ? 2 : 0.3;
      if (Math.abs(el.currentTime - target) > slack) {
        asked = performance.now();
        el.currentTime = run ? target + lead : target;
      }
      if (run && el.paused) void el.play().catch(() => {});
      else if (!run && !el.paused) el.pause();
    };
    const timer = window.setInterval(follow, 250);
    return () => {
      window.clearInterval(timer);
      el.removeEventListener("seeked", arrived);
    };
  }, [id]);

  return (
    <div className="music-video">
      <video
        ref={video}
        src={`/api/video/${id}`}
        aria-label={tr("Video for {title}", { title })}
        muted
        playsInline
        disablePictureInPicture
        // On mobile data only what is being watched is fetched.
        preload={onMobileData() ? "metadata" : "auto"}
        onLoadedData={() => setReady(true)}
        onError={() => {
          useUiStore.getState().setVideoOn(false);
          pushToast(tr("There is no video for this song right now."), "warn");
        }}
      />
      {!ready && (
        <div className="music-video-wait" role="status">
          <Loader2 size={22} className="spin" /> {tr("Getting the video...")}
        </div>
      )}
    </div>
  );
}

/** Song or Video, as on a video player. */
export function SongOrVideo() {
  const videoOn = useUiStore((s) => s.videoOn);
  const set = useUiStore((s) => s.setVideoOn);
  return (
    <div className="song-or-video" role="group" aria-label={tr("Show")}>
      {([false, true] as const).map((video) => (
        <button
          key={String(video)}
          className={`btn-glass ${videoOn === video ? "btn-glass-active" : ""}`}
          aria-pressed={videoOn === video}
          onClick={() => set(video)}
        >
          {video ? tr("Video") : tr("Song")}
        </button>
      ))}
    </div>
  );
}
