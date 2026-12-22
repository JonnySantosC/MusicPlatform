import { pickNextIndex, usePlayerStore, type Track } from "../store/player";
import { publishAudioLevel } from "../aura-background/renderer/audioLevelBridge";
import { pushToast } from "../utils/toast";

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

type DeckName = "A" | "B";

/** Somewhere other than this computer's speakers, such as a cast device. */
export interface RemoteOutput {
  load(track: Track, startAt: number): void;
  setPlaying(playing: boolean): void;
  seek(seconds: number): void;
  setVolume(volume: number): void;
}

class AudioEngine {
  private deckA: HTMLAudioElement;
  private deckB: HTMLAudioElement;
  private activeDeckName: DeckName = "A";

  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private masterGain: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private convolverNode: ConvolverNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private pannerNode: StereoPannerNode | null = null;

  private sourceA: MediaElementAudioSourceNode | null = null;
  private sourceB: MediaElementAudioSourceNode | null = null;
  private deckGainA: GainNode | null = null;
  private deckGainB: GainNode | null = null;

  private eqFilters: BiquadFilterNode[] = [];
  private eqBandsState: number[] = new Array(10).fill(0);
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private baseline = 0.08;
  private cooldown = 0;
  private lastTime = 0;
  private currentLoadedUrl = "";
  private standbyLoadedUrl = "";
  private sleepCheckedAt = 0;
  private pendingSeek: number | null = null;
  private isSeeking = false;
  private playToken = 0;
  private spectrumSmooth = new Array(16).fill(0);
  private watchdogTimer: number | null = null;
  private retryCount = 0;
  private consecutiveFailures = 0;

  private crossfadeActive = false;
  private crossfadeTimer: number | null = null;
  private crossfadeToken = 0;

  private remote: RemoteOutput | null = null;
  private remoteLoadedUrl = "";
  private remoteFinished = false;

  constructor() {
    this.deckA = this.createDeck("A");
    this.deckB = this.createDeck("B");
    this.setupMediaSession();
  }

  private createDeck(name: DeckName): HTMLAudioElement {
    const el = new Audio();
    el.crossOrigin = "anonymous";
    el.preload = "auto";
    el.volume = 1;

    const applyPendingSeek = () => {
      if (name === this.activeDeckName && this.pendingSeek !== null && el.readyState >= 1) {
        try { el.currentTime = this.pendingSeek; } catch {}
      }
    };

    el.addEventListener("loadedmetadata", () => {
      if (name === this.activeDeckName) {
        const dur = el.duration;
        usePlayerStore.getState().setDuration(Number.isFinite(dur) ? dur : 0);
      }
      applyPendingSeek();
    });

    el.addEventListener("canplay", () => {
      if (name === this.activeDeckName) {
        applyPendingSeek();
        this.clearWatchdog();
      }
    });

    el.addEventListener("playing", () => {
      if (name === this.activeDeckName) {
        this.clearWatchdog();
        this.retryCount = 0;
        this.consecutiveFailures = 0;
        usePlayerStore.getState().setBuffering(false, "");
      }
    });

    el.addEventListener("waiting", () => {
      if (name !== this.activeDeckName) return;
      const s = usePlayerStore.getState();
      if (s.isPlaying) {
        s.setBuffering(true, "Buffering...");
        this.armWatchdogForCurrent();
      }
    });

    el.addEventListener("stalled", () => {
      if (name !== this.activeDeckName) return;
      const s = usePlayerStore.getState();
      if (s.isPlaying) {
        s.setBuffering(true, "Stream stalled, recovering...");
        this.armWatchdogForCurrent();
      }
    });

    el.addEventListener("error", () => {
      if (name !== this.activeDeckName) return;
      this.handlePlaybackFailure("Stream error");
    });

    el.addEventListener("seeked", () => {
      if (name !== this.activeDeckName) return;
      this.pendingSeek = null;
      this.isSeeking = false;
      usePlayerStore.getState().setProgress(el.currentTime || 0);
    });

    el.addEventListener("timeupdate", () => {
      const state = usePlayerStore.getState();
      const isActive = name === this.activeDeckName;

      if (isActive && !this.isSeeking && this.pendingSeek === null) {
        state.setProgress(el.currentTime || 0);
      }

      const cur = el.currentTime || 0;
      const dur = el.duration || (isActive ? state.duration : 0) || 0;

      if (isActive && dur > 0 && Number.isFinite(dur)) {
        if ("mediaSession" in navigator) {
          try {
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: el.playbackRate,
              position: Math.min(cur, dur),
            });
          } catch {}
        }

        const fadeSec = state.crossfadeSeconds;
        if (
          fadeSec > 0 &&
          state.isPlaying &&
          !this.crossfadeActive &&
          !this.isSeeking &&
          dur > fadeSec + 3 &&
          cur >= dur - fadeSec
        ) {
          this.maybeStartCrossfade(fadeSec);
        }
      }

      if (isActive) this.checkSleepTimer();
    });

    el.addEventListener("ended", () => {
      if (name !== this.activeDeckName) return;
      if (this.crossfadeActive) return;
      this.onTrackEnded(() => {
        el.currentTime = 0;
        void el.play();
      });
    });

    return el;
  }

  /** What happens after a song finishes, here or on the cast device. */
  private onTrackEnded(replay: () => void) {
    const state = usePlayerStore.getState();
    if (state.sleepAtTrackEnd) {
      state.clearSleepTimer();
      state.setIsPlaying(false);
      publishAudioLevel(0, 0, 0);
      pushToast("Sleep timer ended — playback paused", "info");
      return;
    }
    if (state.repeat === "one") {
      replay();
      return;
    }

    // With shuffle on, the last queue position is not the end of the music.
    const shuffling = state.shuffle && state.tracks.length > 1;
    const isLast = state.currentIndex >= state.tracks.length - 1;
    if (!shuffling && isLast && state.repeat === "off") {
      if (state.autoplayRadio && state.tracks.length > 0) {
        const lastTrack = state.tracks[state.currentIndex];
        const seed = lastTrack ? `${lastTrack.title} ${lastTrack.artist}` : "chill music mix";
        fetch(`/api/radio?seed=${encodeURIComponent(seed)}`)
          .then((r) => (r.ok ? r.json() : Promise.reject(new Error("radio"))))
          .then((data) => {
            if (data.results?.length) {
              usePlayerStore.getState().replaceQueueAndPlay(data.results, 0);
            } else {
              state.setIsPlaying(false);
            }
          })
          .catch(() => state.setIsPlaying(false));
      } else {
        state.setIsPlaying(false);
      }
      return;
    }

    state.nextTrack();
  }

  private checkSleepTimer() {
    const now = Date.now();
    if (now - this.sleepCheckedAt <= 400) return;
    this.sleepCheckedAt = now;
    const state = usePlayerStore.getState();
    if (!state.sleepEndsAt) return;

    if (now < state.sleepEndsAt) {
      const remainingMs = state.sleepEndsAt - now;
      const fadeMs = (state.sleepFadeSeconds || 0) * 1000;
      if (fadeMs > 0 && remainingMs <= fadeMs && this.masterGain && this.ctx) {
        const ratio = Math.max(0.001, remainingMs / fadeMs);
        this.masterGain.gain.setTargetAtTime(state.volume * ratio, this.ctx.currentTime, 0.1);
      }
      return;
    }
    state.clearSleepTimer();
    state.setIsPlaying(false);
    this.pauseAllDecks();
    this.setVolume(state.volume);
    publishAudioLevel(0, 0, 0);
    pushToast("Sleep timer ended — playback paused", "info");
  }

  private position() {
    return this.remote ? usePlayerStore.getState().progress : this.activeDeck.currentTime;
  }

  /** Move playback to a cast device, or back to this computer with null. */
  public setRemoteOutput(output: RemoteOutput | null) {
    const state = usePlayerStore.getState();
    this.remote = output;
    this.remoteLoadedUrl = "";
    this.remoteFinished = false;
    this.clearWatchdog();
    this.cancelCrossfade();
    this.pauseAllDecks();
    publishAudioLevel(0, 0, 0);
    state.setBuffering(false, "");

    if (output) {
      void this.syncPlayback();
      return;
    }

    // Come back paused at the same spot, so nothing starts playing by surprise.
    const track = state.tracks[state.currentIndex];
    const position = state.progress;
    if (track && this.currentLoadedUrl !== track.audioUrl) {
      this.currentLoadedUrl = track.audioUrl;
      this.standbyLoadedUrl = "";
      this.activeDeck.src = track.audioUrl;
      this.activeDeck.load();
    }
    state.setIsPlaying(false);
    if (track) this.seek(position);
  }

  /** Called regularly while the cast device is playing. */
  public remoteTick() {
    this.checkSleepTimer();
  }

  public remoteEnded() {
    this.remoteFinished = true;
    usePlayerStore.getState().setProgress(0);
    this.onTrackEnded(() => void this.syncPlayback());
  }

  private syncRemote(remote: RemoteOutput, track: Track) {
    const state = usePlayerStore.getState();
    const newTrack = this.remoteLoadedUrl !== track.audioUrl;
    // A finished song is sent again only when it is asked to play again.
    if (newTrack || (this.remoteFinished && state.isPlaying)) {
      const resumingFromHere = !this.remoteLoadedUrl && this.currentLoadedUrl === track.audioUrl;
      this.remoteLoadedUrl = track.audioUrl;
      this.remoteFinished = false;
      if (!resumingFromHere) state.recordPlay(track);
      remote.load(track, state.progress);
    } else {
      remote.setPlaying(state.isPlaying);
    }
    this.updateMediaSession(track);
  }

  private updateMediaSession(track: Track) {
    if (!("mediaSession" in navigator)) return;
    try {
      const absCover = track.coverUrl.startsWith("http")
        ? track.coverUrl
        : new URL(track.coverUrl, window.location.origin).href;
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title,
        artist: track.artist,
        album: "Aura Music",
        artwork: [{ src: absCover, sizes: "512x512", type: "image/jpeg" }],
      });
      navigator.mediaSession.playbackState = usePlayerStore.getState().isPlaying
        ? "playing"
        : "paused";
    } catch {}
  }

  private get activeDeck(): HTMLAudioElement {
    return this.activeDeckName === "A" ? this.deckA : this.deckB;
  }

  private get standbyDeck(): HTMLAudioElement {
    return this.activeDeckName === "A" ? this.deckB : this.deckA;
  }

  private get activeDeckGain(): GainNode | null {
    return this.activeDeckName === "A" ? this.deckGainA : this.deckGainB;
  }

  private get standbyDeckGain(): GainNode | null {
    return this.activeDeckName === "A" ? this.deckGainB : this.deckGainA;
  }

  private pauseAllDecks() {
    this.deckA.pause();
    this.deckB.pause();
  }

  private clearWatchdog() {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private armWatchdog(ms: number) {
    this.clearWatchdog();
    this.watchdogTimer = window.setTimeout(() => {
      this.watchdogTimer = null;
      const s = usePlayerStore.getState();
      if (!s.isPlaying) return;
      const deck = this.activeDeck;
      if (deck.readyState >= 3 && !deck.paused) return;
      this.handlePlaybackFailure("Stream took too long to respond");
    }, ms);
  }

  private armWatchdogForCurrent() {
    const s = usePlayerStore.getState();
    const track = s.tracks[s.currentIndex];
    const started = (this.activeDeck.currentTime || 0) > 0;
    if (started) {
      this.armWatchdog(20000);
    } else {
      this.armWatchdog(track?.source === "local" ? 9000 : 35000);
    }
  }

  private cancelCrossfade() {
    if (this.crossfadeTimer !== null) {
      window.clearTimeout(this.crossfadeTimer);
      this.crossfadeTimer = null;
    }
    this.crossfadeActive = false;
    this.crossfadeToken += 1;
    const standby = this.standbyDeck;
    standby.pause();
    try { standby.currentTime = 0; } catch {}
    if (this.ctx) {
      const now = this.ctx.currentTime;
      if (this.activeDeckGain) {
        this.activeDeckGain.gain.cancelScheduledValues(now);
        this.activeDeckGain.gain.setValueAtTime(1, now);
      }
      if (this.standbyDeckGain) {
        this.standbyDeckGain.gain.cancelScheduledValues(now);
        this.standbyDeckGain.gain.setValueAtTime(0, now);
      }
    }
  }

  public cancelCrossfadeIfActive() {
    if (this.crossfadeActive) this.cancelCrossfade();
  }

  private maybeStartCrossfade(fadeSec: number) {
    const state = usePlayerStore.getState();
    if (state.repeat === "one" || state.sleepAtTrackEnd) return;
    if (state.tracks.length <= 1) return;

    const nextIndex = pickNextIndex(state);
    if (nextIndex === null) return;
    const nextTrack = state.tracks[nextIndex];
    if (!nextTrack || nextTrack.audioUrl === this.currentLoadedUrl) return;

    this.startCrossfade(nextTrack, nextIndex, fadeSec);
  }

  private startCrossfade(nextTrack: Track, nextIndex: number, fadeSec: number) {
    if (!this.ctx || !this.standbyDeckGain || !this.activeDeckGain) return;
    const standby = this.standbyDeck;
    const token = ++this.crossfadeToken;
    this.crossfadeActive = true;

    const now = this.ctx.currentTime;
    this.activeDeckGain.gain.cancelScheduledValues(now);
    this.activeDeckGain.gain.setValueAtTime(1, now);
    this.standbyDeckGain.gain.cancelScheduledValues(now);
    this.standbyDeckGain.gain.setValueAtTime(0, now);

    const onError = () => {
      standby.removeEventListener("error", onError);
      if (token !== this.crossfadeToken) return;
      this.cancelCrossfade();
      this.handlePlaybackFailure("Crossfade stream failed");
    };
    standby.addEventListener("error", onError, { once: true });

    const reusePreloaded =
      this.standbyLoadedUrl === nextTrack.audioUrl && standby.readyState >= 2;

    if (!reusePreloaded) {
      standby.src = nextTrack.audioUrl;
      standby.load();
    }
    this.standbyLoadedUrl = nextTrack.audioUrl;

    const playStandby = () => {
      if (token !== this.crossfadeToken || !this.ctx) return;

      const t0 = this.ctx.currentTime;
      this.activeDeckGain?.gain.linearRampToValueAtTime(0, t0 + fadeSec);
      this.standbyDeckGain?.gain.linearRampToValueAtTime(1, t0 + fadeSec);

      void standby
        .play()
        .then(() => {
          if (token !== this.crossfadeToken) return;

          this.crossfadeTimer = window.setTimeout(() => {
            this.crossfadeTimer = null;
            if (token !== this.crossfadeToken) return;

            standby.removeEventListener("error", onError);

            const oldDeck = this.activeDeck;
            const newDeck = this.standbyDeck;

            oldDeck.pause();
            try { oldDeck.currentTime = 0; } catch {}

            this.activeDeckName = this.activeDeckName === "A" ? "B" : "A";
            this.crossfadeActive = false;
            this.currentLoadedUrl = nextTrack.audioUrl;
            this.standbyLoadedUrl = "";

            if (this.ctx) {
              const t1 = this.ctx.currentTime;
              if (this.activeDeckGain) {
                this.activeDeckGain.gain.cancelScheduledValues(t1);
                this.activeDeckGain.gain.setValueAtTime(1, t1);
              }
              if (this.standbyDeckGain) {
                this.standbyDeckGain.gain.cancelScheduledValues(t1);
                this.standbyDeckGain.gain.setValueAtTime(0, t1);
              }
            }

            const state = usePlayerStore.getState();
            state.recordPlay(nextTrack);

            if ("mediaSession" in navigator) {
              try {
                const absCover = nextTrack.coverUrl.startsWith("http")
                  ? nextTrack.coverUrl
                  : new URL(nextTrack.coverUrl, window.location.origin).href;
                navigator.mediaSession.metadata = new MediaMetadata({
                  title: nextTrack.title,
                  artist: nextTrack.artist,
                  album: "Aura Music",
                  artwork: [{ src: absCover, sizes: "512x512", type: "image/jpeg" }],
                });
              } catch {}
            }

            usePlayerStore.setState({
              currentIndex: nextIndex,
              progress: newDeck.currentTime || 0,
              duration: Number.isFinite(newDeck.duration)
                ? newDeck.duration
                : nextTrack.duration || 0,
              buffering: false,
              bufferingText: "",
            });
          }, Math.max(400, fadeSec * 1000));
        })
        .catch(() => {
          standby.removeEventListener("error", onError);
          this.cancelCrossfade();
          this.handlePlaybackFailure("Crossfade failed");
        });
    };

    if (standby.readyState >= 2) {
      playStandby();
    } else {
      standby.addEventListener("canplay", playStandby, { once: true });
    }
  }

  private handlePlaybackFailure(reason: string) {
    this.clearWatchdog();
    const state = usePlayerStore.getState();
    state.setBuffering(false, "");
    this.cancelCrossfade();

    if (this.retryCount < 1 && state.isPlaying) {
      this.retryCount += 1;
      state.setBuffering(true, "Retrying stream...");
      pushToast(`${reason} — retrying once...`, "warn");
      const url = this.currentLoadedUrl;
      const deck = this.activeDeck;
      window.setTimeout(() => {
        try {
          deck.pause();
          deck.src = url;
          deck.load();
          this.armWatchdogForCurrent();
          void deck.play().catch(() => this.skipAfterFailure());
        } catch {
          this.skipAfterFailure();
        }
      }, 700);
      return;
    }
    this.skipAfterFailure();
  }

  private skipAfterFailure() {
    const state = usePlayerStore.getState();
    this.retryCount = 0;
    state.setBuffering(false, "");
    this.consecutiveFailures += 1;

    if (this.consecutiveFailures >= 3) {
      this.consecutiveFailures = 0;
      state.setIsPlaying(false);
      this.pauseAllDecks();
      pushToast("Stopped after 3 failed tracks. Try another source.", "warn");
      publishAudioLevel(0, 0, 0);
      return;
    }

    if (state.tracks.length > 1) {
      pushToast("Skipping unavailable track...", "warn");
      state.nextTrack();
    } else {
      pushToast("Could not play this track. Try another source.", "warn");
      state.setIsPlaying(false);
      publishAudioLevel(0, 0, 0);
    }
  }

  private createImpulseResponse(ctx: AudioContext, seconds = 1.6, decay = 2.4) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * seconds);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  private setupMediaSession() {
    if (!("mediaSession" in navigator)) return;
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        usePlayerStore.getState().setIsPlaying(true);
        void this.syncPlayback();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        usePlayerStore.getState().setIsPlaying(false);
        this.pauseAllDecks();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        usePlayerStore.getState().prevTrack()
      );
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        usePlayerStore.getState().nextTrack()
      );
      navigator.mediaSession.setActionHandler("seekbackward", () =>
        this.seek(Math.max(0, this.position() - 10))
      );
      navigator.mediaSession.setActionHandler("seekforward", () =>
        this.seek(this.position() + 10) // seek() stops at the end
      );
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (typeof d.seekTime === "number") this.seek(d.seekTime);
      });
    } catch {}
  }

  public async unlock() {
    this.ensureGraph();
    if (this.ctx?.state === "suspended") await this.ctx.resume();
  }

  private ensureGraph() {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();

    this.sourceA = this.ctx.createMediaElementSource(this.deckA);
    this.sourceB = this.ctx.createMediaElementSource(this.deckB);
    this.deckGainA = this.ctx.createGain();
    this.deckGainB = this.ctx.createGain();
    this.deckGainA.gain.value = this.activeDeckName === "A" ? 1 : 0;
    this.deckGainB.gain.value = this.activeDeckName === "B" ? 1 : 0;

    this.eqFilters = EQ_FREQUENCIES.map((freq, i) => {
      const f = this.ctx!.createBiquadFilter();
      f.type = "peaking";
      f.frequency.value = freq;
      f.Q.value = 1.1;
      f.gain.value = this.eqBandsState[i] ?? 0;
      return f;
    });

    this.compressorNode = this.ctx.createDynamicsCompressor();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.minDecibels = -88;
    this.analyser.maxDecibels = -16;
    this.analyser.smoothingTimeConstant = 0.72;

    this.convolverNode = this.ctx.createConvolver();
    this.convolverNode.buffer = this.createImpulseResponse(this.ctx);
    this.dryGain = this.ctx.createGain();
    this.wetGain = this.ctx.createGain();
    this.pannerNode = this.ctx.createStereoPanner();

    const initial = usePlayerStore.getState();
    const wet = initial.reverbMix ?? 0.14;
    this.dryGain.gain.value = 1 - wet * 0.45;
    this.wetGain.gain.value = wet * 0.55;
    this.pannerNode.pan.value = initial.stereoPan ?? 0;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = initial.volume;

    this.sourceA.connect(this.deckGainA);
    this.sourceB.connect(this.deckGainB);
    this.deckGainA.connect(this.eqFilters[0]);
    this.deckGainB.connect(this.eqFilters[0]);

    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }
    const lastEq = this.eqFilters[this.eqFilters.length - 1];
    lastEq.connect(this.compressorNode);
    this.compressorNode.connect(this.analyser);

    this.analyser.connect(this.dryGain);
    this.analyser.connect(this.convolverNode);
    this.convolverNode.connect(this.wetGain);

    this.dryGain.connect(this.pannerNode);
    this.wetGain.connect(this.pannerNode);
    this.pannerNode.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);

    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.applyNormalization(initial.normalizeAudio);
    this.lastTime = performance.now();
    this.startLoop();
  }

  private startLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      if (!this.analyser || !this.freqData || !this.timeData) return;

      const dt = Math.min(0.1, (now - this.lastTime) / 1000);
      this.lastTime = now;

      const state = usePlayerStore.getState();
      if (!state.isPlaying || this.activeDeck.paused) {
        for (let b = 0; b < this.spectrumSmooth.length; b++) this.spectrumSmooth[b] *= 0.82;
        publishAudioLevel(0, 0, 0, this.spectrumSmooth);
        return;
      }

      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);

      const sampleRate = this.ctx?.sampleRate ?? 44100;
      const binHz = sampleRate / this.analyser.fftSize;

      const startBin = Math.max(1, Math.floor(25 / binHz));
      const endBin = Math.min(this.freqData.length - 1, Math.ceil(180 / binHz));

      let bassSum = 0;
      for (let i = startBin; i <= endBin; i++) bassSum += this.freqData[i];
      const instantBass = Math.min(1, bassSum / Math.max(1, endBin - startBin + 1) / 255);

      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const v = (this.timeData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      const shapedLevel = Math.min(1, Math.pow(Math.min(1, rms * 3.1), 1.3));
      const shapedBass = Math.min(1, Math.pow(Math.min(1, instantBass * 1.45), 1.15));

      const novelty = (instantBass - this.baseline) / Math.max(0.045, this.baseline);
      this.cooldown = Math.max(0, this.cooldown - dt);
      let onset = 0;
      if (this.cooldown === 0 && instantBass > 0.16 && novelty > 0.22) {
        onset = Math.min(1, novelty * 0.9);
        this.cooldown = 0.11;
      }

      const alpha =
        instantBass > this.baseline
          ? 1 - Math.exp(-dt / 0.09)
          : 1 - Math.exp(-dt / 0.32);
      this.baseline += (instantBass - this.baseline) * alpha;

      const isPhone = typeof window !== "undefined" && window.innerWidth < 900;
      const shouldComputeSpectrum = state.showSpectrum && !isPhone;

      if (shouldComputeSpectrum) {
        const minBin = Math.max(1, Math.floor(35 / binHz));
        const maxBin = Math.min(this.freqData.length - 1, Math.floor(14000 / binHz));
        const spanRatio = maxBin / minBin;
        for (let b = 0; b < 16; b++) {
          const lo = Math.max(minBin, Math.floor(minBin * Math.pow(spanRatio, b / 16)));
          const hi = Math.min(maxBin, Math.max(lo + 1, Math.floor(minBin * Math.pow(spanRatio, (b + 1) / 16))));
          let s = 0;
          for (let i = lo; i <= hi; i++) s += this.freqData[i];
          const avg = s / Math.max(1, hi - lo + 1) / 255;
          const trebleComp = 1 + Math.pow(b / 15, 1.1) * 1.45;
          const target = Math.min(1, avg * trebleComp);

          const prev = this.spectrumSmooth[b] ?? 0;
          this.spectrumSmooth[b] =
            target > prev
              ? prev + (target - prev) * Math.min(1, dt * 24)
              : prev * Math.exp(-dt * 7.5);
        }
      } else {
        this.spectrumSmooth.fill(0);
      }

      const sens = state.fluidSensitivity ?? 1;
      publishAudioLevel(
        Math.min(1, shapedLevel * Math.min(1.35, sens)),
        Math.min(1, shapedBass * Math.min(1.35, sens)),
        Math.min(1, onset * sens),
        this.spectrumSmooth // the bridge takes its own copy
      );
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public applyNormalization(enabled: boolean) {
    if (!this.compressorNode || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.compressorNode.threshold.setTargetAtTime(enabled ? -20 : 0, now, 0.03);
    this.compressorNode.ratio.setTargetAtTime(enabled ? 4 : 1, now, 0.03);
  }

  public setReverbMix(wet: number) {
    const clamped = Math.max(0, Math.min(1, wet));
    if (this.wetGain && this.dryGain && this.ctx) {
      this.wetGain.gain.setTargetAtTime(clamped * 0.62, this.ctx.currentTime, 0.03);
      this.dryGain.gain.setTargetAtTime(1 - clamped * 0.35, this.ctx.currentTime, 0.03);
    }
  }

  public setStereoPan(pan: number) {
    const clamped = Math.max(-1, Math.min(1, pan));
    if (this.pannerNode && this.ctx) {
      this.pannerNode.pan.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
  }

  public async syncPlayback() {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    if (!track) {
      this.pauseAllDecks();
      this.cancelCrossfade();
      state.setBuffering(false, "");
      publishAudioLevel(0, 0, 0);
      return;
    }

    if (this.remote) {
      this.pauseAllDecks();
      this.clearWatchdog();
      this.syncRemote(this.remote, track);
      return;
    }

    this.ensureGraph();
    const token = ++this.playToken;
    const deck = this.activeDeck;
    const trackChanged = this.currentLoadedUrl !== track.audioUrl;

    if (trackChanged) {
      this.cancelCrossfade();
      this.currentLoadedUrl = track.audioUrl;
      this.standbyLoadedUrl = "";
      this.pendingSeek = null;
      this.retryCount = 0;
      this.clearWatchdog();
      this.pauseAllDecks();

      deck.src = track.audioUrl;
      deck.load();

      if (this.ctx && this.activeDeckGain && this.standbyDeckGain) {
        const now = this.ctx.currentTime;
        this.activeDeckGain.gain.cancelScheduledValues(now);
        this.activeDeckGain.gain.setValueAtTime(1, now);
        this.standbyDeckGain.gain.cancelScheduledValues(now);
        this.standbyDeckGain.gain.setValueAtTime(0, now);
      }

      state.recordPlay(track);

      // The next song is only predictable when shuffle is off.
      if (state.preloadNext && !state.shuffle) {
        const nextIndex = pickNextIndex(state);
        const nextTrack = nextIndex === null ? null : state.tracks[nextIndex];
        if (nextTrack && nextTrack.audioUrl && nextTrack.audioUrl !== track.audioUrl) {
          const standby = this.standbyDeck;
          try {
            standby.src = nextTrack.audioUrl;
            standby.load();
            this.standbyLoadedUrl = nextTrack.audioUrl;
          } catch {}
        }
      }

      if (state.isPlaying) {
        state.setBuffering(true, "Loading stream...");
      }
    }

    this.updateMediaSession(track);

    this.setVolume(state.volume);
    this.setEQ(state.eqBands);
    this.setReverbMix(state.reverbMix);
    this.setStereoPan(state.stereoPan);
    this.setPlaybackRate(state.playbackRate);
    this.applyNormalization(state.normalizeAudio);

    if (state.isPlaying) {
      this.armWatchdog(track.source === "local" ? 9000 : 35000);
      try {
        await deck.play();
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name;
        if (name === "AbortError") return;
        if (token === this.playToken) {
          this.handlePlaybackFailure("Playback blocked or failed");
        }
      }
    } else {
      this.clearWatchdog();
      this.cancelCrossfade();
      this.pauseAllDecks();
      this.setVolume(state.volume);
      state.setBuffering(false, "");
      publishAudioLevel(0, 0, 0);
    }
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const state = usePlayerStore.getState();
    const max = state.duration > 0 ? state.duration : seconds;
    const clamped = Math.max(0, Math.min(max, seconds));
    state.setProgress(clamped);
    if (this.remote) {
      this.remote.seek(clamped);
      return;
    }
    this.pendingSeek = clamped;
    this.isSeeking = true;
    this.cancelCrossfade();
    const deck = this.activeDeck;
    try {
      if (deck.readyState >= 1) deck.currentTime = clamped;
    } catch {}
    window.setTimeout(() => {
      this.isSeeking = false;
      if (this.pendingSeek === clamped && deck.readyState >= 1) {
        try {
          if (Math.abs(deck.currentTime - clamped) > 1) {
            deck.currentTime = clamped;
          }
        } catch {}
        this.pendingSeek = null;
      }
      this.setVolume(usePlayerStore.getState().volume);
    }, 250);
  }

  public setVolume(v: number) {
    const clamped = Math.max(0, Math.min(1, v));
    this.remote?.setVolume(clamped);
    this.deckA.volume = 1;
    this.deckB.volume = 1;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.01);
    }
  }

  public setEQ(bands: number[]) {
    this.eqBandsState = [...bands];
    if (!this.ctx || !this.eqFilters.length) return;
    this.eqFilters.forEach((f, i) =>
      f.gain.setTargetAtTime(bands[i] ?? 0, this.ctx!.currentTime, 0.02)
    );
  }

  public setPlaybackRate(rate: number) {
    if (!Number.isFinite(rate)) return;
    const clamped = Math.max(0.5, Math.min(2, rate));
    this.deckA.playbackRate = clamped;
    this.deckB.playbackRate = clamped;
  }

  public destroy() {
    this.clearWatchdog();
    this.cancelCrossfade();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pauseAllDecks();
    try { this.ctx?.close(); } catch {}
  }
}

declare global {
  interface Window {
    __auraAudioEngine?: AudioEngine;
  }
}

export const audioEngine =
  window.__auraAudioEngine ?? (window.__auraAudioEngine = new AudioEngine());

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => audioEngine.destroy());
}

let prevStore = usePlayerStore.getState();
usePlayerStore.subscribe((state) => {
  if (state.volume !== prevStore.volume) audioEngine.setVolume(state.volume);
  // Cancelling a sleep timer mid fade-out must bring the volume back.
  if (prevStore.sleepEndsAt && !state.sleepEndsAt) audioEngine.setVolume(state.volume);
  if (state.eqBands !== prevStore.eqBands) audioEngine.setEQ(state.eqBands);
  if (state.reverbMix !== prevStore.reverbMix) audioEngine.setReverbMix(state.reverbMix);
  if (state.stereoPan !== prevStore.stereoPan) audioEngine.setStereoPan(state.stereoPan);
  if (state.playbackRate !== prevStore.playbackRate) {
    audioEngine.setPlaybackRate(state.playbackRate);
  }
  if (state.normalizeAudio !== prevStore.normalizeAudio) {
    audioEngine.applyNormalization(state.normalizeAudio);
  }
  if (state.tracks !== prevStore.tracks) {
    audioEngine.cancelCrossfadeIfActive();
  }
  const restartRequested = state.restartEpoch !== prevStore.restartEpoch;
  const trackChanged =
    state.currentIndex !== prevStore.currentIndex ||
    state.tracks !== prevStore.tracks;
  const playChanged = state.isPlaying !== prevStore.isPlaying;
  prevStore = state;
  if (restartRequested) {
    audioEngine.seek(0);
    if (state.isPlaying) void audioEngine.syncPlayback();
  } else if (trackChanged || playChanged) {
    void audioEngine.syncPlayback();
  }
});