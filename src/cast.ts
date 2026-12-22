// Casting to a TV or speaker with Google Cast (Chromecast, Google TV, Nest).
// Google's sender script is only downloaded the first time you press Cast.
import { audioEngine, type RemoteOutput } from "./audio/audioEngine";
import { usePlayerStore, type Track } from "./store/player";
import { pushToast } from "./utils/toast";

const SDK_URL = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";

// The small part of the Cast SDK that is used here.
type Done = (error?: unknown) => void;
interface CastMedia {
  playerState: "IDLE" | "PLAYING" | "PAUSED" | "BUFFERING";
  idleReason: string | null;
  media?: { duration: number | null };
  getEstimatedTime(): number;
  play(request: null, ok: Done, fail: Done): void;
  pause(request: null, ok: Done, fail: Done): void;
  seek(request: { currentTime: number }, ok: Done, fail: Done): void;
  setVolume(request: object, ok: Done, fail: Done): void;
}
interface CastSession {
  loadMedia(request: object): Promise<unknown>;
  getMediaSession(): CastMedia | null;
  getCastDevice(): { friendlyName: string };
}
interface CastContext {
  setOptions(options: object): void;
  requestSession(): Promise<unknown>;
  getCurrentSession(): CastSession | null;
  endCurrentSession(stopCasting: boolean): void;
  addEventListener(type: string, listener: (event: { sessionState: string }) => void): void;
  removeEventListener(type: string, listener: (event: { sessionState: string }) => void): void;
}
declare global {
  interface Window {
    __onGCastApiAvailable?: (available: boolean) => void;
    cast?: {
      framework: {
        CastContext: { getInstance(): CastContext };
        CastContextEventType: { SESSION_STATE_CHANGED: string };
        SessionState: { SESSION_ENDED: string };
      };
    };
    chrome?: {
      cast?: {
        AutoJoinPolicy: { ORIGIN_SCOPED: string };
        Image: new (url: string) => object;
        Volume: new (level: number) => object;
        media: {
          DEFAULT_MEDIA_RECEIVER_APP_ID: string;
          MediaInfo: new (url: string, contentType: string) => { metadata?: object };
          MusicTrackMediaMetadata: new () => {
            title?: string;
            artist?: string;
            images?: object[];
          };
          LoadRequest: new (info: object) => { currentTime?: number; autoplay?: boolean };
          SeekRequest: new () => { currentTime: number };
          VolumeRequest: new (volume: object) => object;
        };
      };
    };
  }
}

/** Chrome on the computer that runs Aura. (The desktop build cannot cast.) */
export function castSupported() {
  return (
    "chrome" in window &&
    ["localhost", "127.0.0.1"].includes(window.location.hostname) &&
    window.location.protocol === "http:"
  );
}

let sdk: Promise<void> | null = null;

function loadSdk() {
  if (window.cast?.framework) return Promise.resolve();
  sdk ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      window.clearTimeout(timer);
      script.remove();
      sdk = null; // let the next press try again
      reject(new Error("Casting is not available here. Use Google Chrome and check your internet."));
    };
    const timer = window.setTimeout(fail, 10_000);
    window.__onGCastApiAvailable = (available) => {
      if (!available) return fail();
      window.clearTimeout(timer);
      resolve();
    };
    script.src = SDK_URL;
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return sdk;
}

/** The address the cast device should open for this song. */
async function castSource(track: Track): Promise<{ url: string; contentType: string }> {
  const source = new URL(track.audioUrl, window.location.origin);
  let query = "";
  if (source.pathname.startsWith("/api/stream/")) {
    query = `id=${encodeURIComponent(source.pathname.slice("/api/stream/".length))}`;
  } else if (source.pathname === "/api/local/stream") {
    query = `path=${encodeURIComponent(source.searchParams.get("path") ?? "")}`;
  } else if (source.protocol === "https:") {
    // Internet Archive files are public: the device fetches them itself.
    const types: Record<string, string> = {
      mp3: "audio/mpeg", ogg: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4",
      flac: "audio/flac", wav: "audio/wav", aac: "audio/aac",
    };
    const extension = source.pathname.split(".").pop()?.toLowerCase() ?? "";
    return { url: source.href, contentType: types[extension] ?? "audio/mpeg" };
  }
  const res = await fetch(`/api/cast/link?${query}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.url) throw new Error(data?.error || "Could not prepare that song.");
  return data;
}

function artwork(track: Track) {
  const id = /^\/api\/cover\/([A-Za-z0-9_-]+)$/.exec(track.coverUrl)?.[1];
  if (id) return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  return track.coverUrl.startsWith("https://") ? track.coverUrl : null;
}

const ignore = () => {};

function createOutput(session: CastSession, deviceName: string) {
  const api = window.chrome!.cast!;
  let media: CastMedia | null = null;
  let loadId = 0;
  // What the TV was last asked to do. Anything else means its own remote was used.
  let wantsPlaying = false;
  let commandedAt = 0;

  const output: RemoteOutput = {
    load(track, startAt) {
      const id = ++loadId;
      media = null;
      const store = usePlayerStore.getState();
      store.setBuffering(true, `Sending to ${deviceName}...`);

      void (async () => {
        const source = await castSource(track);
        if (id !== loadId) return; // another song was picked meanwhile
        const info = new api.media.MediaInfo(source.url, source.contentType);
        const details = new api.media.MusicTrackMediaMetadata();
        details.title = track.title;
        details.artist = track.artist;
        const image = artwork(track);
        if (image) details.images = [new api.Image(image)];
        info.metadata = details;

        const request = new api.media.LoadRequest(info);
        request.currentTime = startAt;
        request.autoplay = usePlayerStore.getState().isPlaying;
        const error = await session.loadMedia(request);
        if (error) throw new Error(`${deviceName} could not play this song.`);
        if (id !== loadId) return;

        media = session.getMediaSession();
        wantsPlaying = Boolean(request.autoplay);
        commandedAt = Date.now();
        const now = usePlayerStore.getState();
        now.setBuffering(false, "");
        output.setVolume(now.volume);
        output.setPlaying(now.isPlaying);
      })().catch((err: unknown) => {
        if (id !== loadId) return;
        const store = usePlayerStore.getState();
        store.setBuffering(false, "");
        store.setIsPlaying(false);
        pushToast(err instanceof Error ? err.message : `${deviceName} could not play this song.`, "warn");
      });
    },
    setPlaying(playing) {
      if (!media || playing === wantsPlaying) return;
      wantsPlaying = playing;
      commandedAt = Date.now();
      if (playing) media.play(null, ignore, ignore);
      else media.pause(null, ignore, ignore);
    },
    seek(seconds) {
      if (!media) return;
      commandedAt = Date.now();
      const request = new api.media.SeekRequest();
      request.currentTime = seconds;
      media.seek(request, ignore, ignore);
    },
    setVolume(volume) {
      // The stream's volume: the TV's own volume setting is left alone.
      media?.setVolume(new api.media.VolumeRequest(new api.Volume(volume)), ignore, ignore);
    },
  };

  const poll = () => {
    if (!media) return;
    const state = media.playerState;
    const store = usePlayerStore.getState();

    if (state === "IDLE") {
      const reason = media.idleReason;
      if (reason === "FINISHED") {
        media = null;
        audioEngine.remoteEnded();
      } else if (reason === "ERROR") {
        media = null;
        store.setIsPlaying(false);
        pushToast(`${deviceName} could not play this song. Is Aura allowed through the firewall?`, "warn");
      }
      return;
    }

    if (state !== "BUFFERING") {
      // Pause or play pressed on the TV itself (after our own commands settle).
      const playing = state === "PLAYING";
      if (playing !== wantsPlaying && Date.now() - commandedAt > 2000) {
        wantsPlaying = playing;
        store.setIsPlaying(playing);
      }
      store.setProgress(media.getEstimatedTime());
      if (media.media?.duration) store.setDuration(media.media.duration);
    }
    audioEngine.remoteTick();
  };

  return {
    output,
    poll,
    stop() {
      loadId += 1;
      media = null;
    },
  };
}

let stopCasting: (() => void) | null = null;

/** The Cast button: pick a device, or stop when already casting. */
export async function toggleCasting() {
  try {
    await loadSdk();
    const { framework } = window.cast!;
    const api = window.chrome!.cast!;
    const context = framework.CastContext.getInstance();

    if (stopCasting) {
      context.endCurrentSession(true);
      stopCasting();
      return;
    }

    context.setOptions({
      receiverApplicationId: api.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
      autoJoinPolicy: api.AutoJoinPolicy.ORIGIN_SCOPED,
    });
    const error = await context.requestSession();
    if (error) throw error;
    const session = context.getCurrentSession();
    if (!session) return;

    const deviceName = session.getCastDevice().friendlyName;
    const player = createOutput(session, deviceName);
    const timer = window.setInterval(player.poll, 500);
    const onSession = (event: { sessionState: string }) => {
      if (event.sessionState === framework.SessionState.SESSION_ENDED) stopCasting?.();
    };
    context.addEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, onSession);

    stopCasting = () => {
      stopCasting = null;
      window.clearInterval(timer);
      context.removeEventListener(framework.CastContextEventType.SESSION_STATE_CHANGED, onSession);
      player.stop();
      usePlayerStore.getState().setCastDevice(null);
      audioEngine.setRemoteOutput(null);
      pushToast("Stopped casting. Paused on this computer.", "info");
    };

    usePlayerStore.getState().setCastDevice(deviceName);
    audioEngine.setRemoteOutput(player.output);
    pushToast(`Casting to ${deviceName}`, "success");
  } catch (err) {
    // The SDK reports errors as a code, or an object holding one.
    const code = typeof err === "string" ? err : (err as { code?: string })?.code;
    if (code === "cancel") return; // the device list was closed
    if (code === "receiver_unavailable") {
      pushToast("No cast devices found on this network.", "warn");
      return;
    }
    pushToast(err instanceof Error ? err.message : "Could not start casting.", "warn");
  }
}
