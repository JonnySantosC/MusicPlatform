// The song's video in the full-screen player. The sound stays with the song
// that is already playing; the silent picture is kept in step with it.

import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { audioEngine } from "../audio/audioEngine";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { pushToast } from "../utils/toast";

export function MusicVideo({ id, title }: { id: string; title: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const follow = () => {
      const { isPlaying, buffering, playbackRate } = usePlayerStore.getState();
      const at = audioEngine.position();
      if (el.readyState < 1 || at === null) return;
      el.playbackRate = playbackRate;
      // A video can end a moment before its sound does.
      const target = Number.isFinite(el.duration) ? Math.min(at, el.duration - 0.05) : at;
      if (Math.abs(el.currentTime - target) > 0.3) el.currentTime = target;
      const run = isPlaying && !buffering && target === at;
      if (run && el.paused) void el.play().catch(() => {});
      else if (!run && !el.paused) el.pause();
    };
    const timer = window.setInterval(follow, 250);
    return () => window.clearInterval(timer);
  }, [id]);

  return (
    <div className="music-video">
      <video
        ref={video}
        src={`/api/video/${id}`}
        aria-label={`Video for ${title}`}
        muted
        playsInline
        disablePictureInPicture
        preload="auto"
        onLoadedData={() => setReady(true)}
        onError={() => {
          useUiStore.getState().setVideoOn(false);
          pushToast("There is no video for this song right now.", "warn");
        }}
      />
      {!ready && (
        <div className="music-video-wait" role="status">
          <Loader2 size={22} className="spin" /> Getting the video...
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
    <div className="song-or-video" role="group" aria-label="Show">
      {([false, true] as const).map((video) => (
        <button
          key={String(video)}
          className={`btn-glass ${videoOn === video ? "btn-glass-active" : ""}`}
          aria-pressed={videoOn === video}
          onClick={() => set(video)}
        >
          {video ? "Video" : "Song"}
        </button>
      ))}
    </div>
  );
}
