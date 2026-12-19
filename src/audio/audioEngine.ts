import { usePlayerStore } from "../store/player";
import { publishAudioLevel } from "../aura-background/renderer/audioLevelBridge";
import { pushToast } from "../utils/toast";

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

class AudioEngine {
  private audio: HTMLAudioElement;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private gainNode: GainNode | null = null;
  private compressorNode: DynamicsCompressorNode | null = null;
  private convolverNode: ConvolverNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private eqFilters: BiquadFilterNode[] = [];
  private eqBandsState: number[] = new Array(10).fill(0);
  private freqData: Uint8Array<ArrayBuffer> | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private rafId: number | null = null;
  private baseline = 0.08;
  private cooldown = 0;
  private lastTime = 0;
  private currentLoadedUrl = "";
  private sleepCheckedAt = 0;
  private pendingSeek: number | null = null;
  private isSeeking = false;
  private crossfadingOut = false;
  private playToken = 0;
  private spectrumSmooth = new Array(16).fill(0);
  private watchdogTimer: number | null = null;
  private retryCount = 0;
  private consecutiveFailures = 0;

  constructor() {
    this.audio = new Audio();
    this.audio.crossOrigin = "anonymous";
    this.audio.preload = "auto";
    this.audio.volume = 1;

    this.setupMediaSession();

    const applyPendingSeek = () => {
      if (this.pendingSeek !== null && this.audio.readyState >= 1) {
        try {
          this.audio.currentTime = this.pendingSeek;
        } catch {}
      }
    };

    this.audio.addEventListener("loadedmetadata", () => {
      const dur = this.audio.duration;
      usePlayerStore.getState().setDuration(Number.isFinite(dur) ? dur : 0);
      applyPendingSeek();
    });

    this.audio.addEventListener("canplay", () => {
      applyPendingSeek();
      this.clearWatchdog();
    });

    this.audio.addEventListener("playing", () => {
      this.clearWatchdog();
      this.retryCount = 0;
      this.consecutiveFailures = 0;
      usePlayerStore.getState().setBuffering(false, "");
    });

    this.audio.addEventListener("waiting", () => {
      const s = usePlayerStore.getState();
      if (s.isPlaying) {
        s.setBuffering(true, "Buffering...");
        this.armWatchdogForCurrent();
      }
    });

    this.audio.addEventListener("stalled", () => {
      const s = usePlayerStore.getState();
      if (s.isPlaying) {
        s.setBuffering(true, "Stream stalled, recovering...");
        this.armWatchdogForCurrent();
      }
    });

    this.audio.addEventListener("error", () => {
      this.handlePlaybackFailure("Stream error");
    });

    this.audio.addEventListener("seeked", () => {
      this.pendingSeek = null;
      this.isSeeking = false;
      usePlayerStore.getState().setProgress(this.audio.currentTime || 0);
    });

    this.audio.addEventListener("timeupdate", () => {
      const state = usePlayerStore.getState();
      const cur = this.audio.currentTime || 0;
      const dur = this.audio.duration || state.duration || 0;

      if (!this.isSeeking && this.pendingSeek === null) {
        state.setProgress(cur);
      }

      const fadeSec = state.crossfadeSeconds;
      if (
        fadeSec > 0 &&
        dur > fadeSec + 2 &&
        cur > dur - fadeSec &&
        this.gainNode &&
        this.ctx
      ) {
        if (!this.crossfadingOut) this.crossfadingOut = true;
        const remaining = Math.max(0, dur - cur);
        const ratio = Math.min(1, remaining / fadeSec);
        this.gainNode.gain.setTargetAtTime(
          state.volume * ratio,
          this.ctx.currentTime,
          0.06
        );
      } else if (
        this.crossfadingOut &&
        (dur <= 0 || cur < dur - (fadeSec || 0) - 0.5)
      ) {
        this.crossfadingOut = false;
        if (this.gainNode && this.ctx) {
          this.gainNode.gain.setTargetAtTime(
            state.volume,
            this.ctx.currentTime,
            0.05
          );
        }
      }

      if ("mediaSession" in navigator && Number.isFinite(dur) && dur > 0) {
        try {
          navigator.mediaSession.setPositionState({
            duration: dur,
            playbackRate: this.audio.playbackRate,
            position: Math.min(cur, dur),
          });
        } catch {}
      }

      const now = Date.now();
      if (now - this.sleepCheckedAt > 400) {
        this.sleepCheckedAt = now;
        if (state.sleepEndsAt && now < state.sleepEndsAt) {
          const remainingMs = state.sleepEndsAt - now;
          const fadeMs = (state.sleepFadeSeconds || 0) * 1000;
          if (
            fadeMs > 0 &&
            remainingMs <= fadeMs &&
            this.gainNode &&
            this.ctx
          ) {
            const ratio = Math.max(0.001, remainingMs / fadeMs);
            this.gainNode.gain.setTargetAtTime(
              state.volume * ratio,
              this.ctx.currentTime,
              0.1
            );
          }
        }
        if (state.sleepEndsAt && now >= state.sleepEndsAt) {
          state.clearSleepTimer();
          state.setIsPlaying(false);
          this.audio.pause();
          this.crossfadingOut = false;
          this.setVolume(state.volume);
          publishAudioLevel(0, 0, 0);
          pushToast("Sleep timer ended — playback paused", "info");
        }
      }
    });

    this.audio.addEventListener("ended", () => {
      const state = usePlayerStore.getState();
      if (state.repeat === "one") {
        this.audio.currentTime = 0;
        void this.audio.play();
        return;
      }

      const isLast = state.currentIndex >= state.tracks.length - 1;
      if (isLast && state.repeat === "off") {
        if (state.autoplayRadio && state.tracks.length > 0) {
          const lastTrack = state.tracks[state.currentIndex];
          const seed = lastTrack
            ? `${lastTrack.title} ${lastTrack.artist}`
            : "chill music mix";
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
    });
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
      if (this.audio.readyState >= 3 && !this.audio.paused) return;
      this.handlePlaybackFailure("Stream took too long to respond");
    }, ms);
  }

  private armWatchdogForCurrent() {
    const s = usePlayerStore.getState();
    const track = s.tracks[s.currentIndex];
    const started = (this.audio.currentTime || 0) > 0;
    if (started) {
      this.armWatchdog(20000);
    } else {
      this.armWatchdog(track?.source === "local" ? 9000 : 35000);
    }
  }

  private handlePlaybackFailure(reason: string) {
    this.clearWatchdog();
    const state = usePlayerStore.getState();
    state.setBuffering(false, "");
    if (this.retryCount < 1 && state.isPlaying) {
      this.retryCount += 1;
      state.setBuffering(true, "Retrying stream...");
      pushToast(`${reason} — retrying once...`, "warn");
      const url = this.currentLoadedUrl;
      window.setTimeout(() => {
        try {
          this.audio.pause();
          this.audio.src = url;
          this.audio.load();
          this.armWatchdogForCurrent();
          void this.audio.play().catch(() => this.skipAfterFailure());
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
      this.audio.pause();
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
        this.audio.pause();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () =>
        usePlayerStore.getState().prevTrack()
      );
      navigator.mediaSession.setActionHandler("nexttrack", () =>
        usePlayerStore.getState().nextTrack()
      );
      navigator.mediaSession.setActionHandler("seekbackward", () =>
        this.seek(Math.max(0, this.audio.currentTime - 10))
      );
      navigator.mediaSession.setActionHandler("seekforward", () =>
        this.seek(Math.min(this.audio.duration || 0, this.audio.currentTime + 10))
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
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    this.ctx = new AudioCtx();
    this.source = this.ctx.createMediaElementSource(this.audio);
    this.audio.volume = 1;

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

    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = initial.volume;

    this.source.connect(this.eqFilters[0]);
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
    this.pannerNode.connect(this.gainNode);
    this.gainNode.connect(this.ctx.destination);

    this.freqData = new Uint8Array(
      new ArrayBuffer(this.analyser.frequencyBinCount)
    );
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
      if (!state.isPlaying || this.audio.paused) {
        this.spectrumSmooth = this.spectrumSmooth.map((v) => v * 0.82);
        publishAudioLevel(0, 0, 0, this.spectrumSmooth);
        return;
      }

      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);

      const sampleRate = this.ctx?.sampleRate ?? 44100;
      const binHz = sampleRate / this.analyser.fftSize;

      const startBin = Math.max(1, Math.floor(25 / binHz));
      const endBin = Math.min(
        this.freqData.length - 1,
        Math.ceil(180 / binHz)
      );

      let bassSum = 0;
      for (let i = startBin; i <= endBin; i++) bassSum += this.freqData[i];
      const instantBass = Math.min(
        1,
        bassSum / Math.max(1, endBin - startBin + 1) / 255
      );

      let sumSq = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const v = (this.timeData[i] - 128) / 128;
        sumSq += v * v;
      }
      const rms = Math.sqrt(sumSq / this.timeData.length);
      const shapedLevel = Math.min(1, Math.pow(Math.min(1, rms * 3.1), 1.3));
      const shapedBass = Math.min(
        1,
        Math.pow(Math.min(1, instantBass * 1.45), 1.15)
      );

      const novelty =
        (instantBass - this.baseline) / Math.max(0.045, this.baseline);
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

      const isPhone =
        typeof window !== "undefined" && window.innerWidth < 900;
      const shouldComputeSpectrum = state.showSpectrum && !isPhone;

      if (shouldComputeSpectrum) {
        const minBin = Math.max(1, Math.floor(35 / binHz));
        const maxBin = Math.min(
          this.freqData.length - 1,
          Math.floor(14000 / binHz)
        );
        const spanRatio = maxBin / minBin;
        for (let b = 0; b < 16; b++) {
          const lo = Math.max(
            minBin,
            Math.floor(minBin * Math.pow(spanRatio, b / 16))
          );
          const hi = Math.min(
            maxBin,
            Math.max(
              lo + 1,
              Math.floor(minBin * Math.pow(spanRatio, (b + 1) / 16))
            )
          );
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
        [...this.spectrumSmooth]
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
      this.dryGain.gain.setTargetAtTime(
        1 - clamped * 0.35,
        this.ctx.currentTime,
        0.03
      );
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
      this.audio.pause();
      state.setBuffering(false, "");
      publishAudioLevel(0, 0, 0);
      return;
    }

    this.ensureGraph();
    const token = ++this.playToken;
    const trackChanged = this.currentLoadedUrl !== track.audioUrl;

    if (trackChanged) {
      this.currentLoadedUrl = track.audioUrl;
      this.pendingSeek = null;
      this.crossfadingOut = false;
      this.retryCount = 0;
      this.clearWatchdog();
      this.audio.pause();

      this.audio.src = track.audioUrl;
      if (this.gainNode && this.ctx) {
        this.gainNode.gain.cancelScheduledValues(this.ctx.currentTime);
        this.gainNode.gain.setValueAtTime(state.volume, this.ctx.currentTime);
      }
      state.recordPlay(track);

      if (state.preloadNext) {
        const nextIdx = state.shuffle ? -1 : state.currentIndex + 1;
        let nextTrack =
          nextIdx >= 0 && nextIdx < state.tracks.length
            ? state.tracks[nextIdx]
            : null;
        if (!nextTrack && state.repeat === "all" && state.tracks.length > 0) {
          nextTrack = state.tracks[0];
        }
        if (nextTrack && nextTrack.audioUrl && nextTrack.audioUrl !== track.audioUrl) {
          fetch(nextTrack.audioUrl, { method: "GET" })
            .then((r) => r.body?.cancel())
            .catch(() => {});
        }
      }

      if (state.isPlaying) {
        state.setBuffering(true, "Loading stream...");
      }
    }

    if ("mediaSession" in navigator) {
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
        navigator.mediaSession.playbackState = state.isPlaying
          ? "playing"
          : "paused";
      } catch {}
    }

    this.setVolume(state.volume);
    this.setEQ(state.eqBands);
    this.setReverbMix(state.reverbMix);
    this.setStereoPan(state.stereoPan);
    this.setPlaybackRate(state.playbackRate);
    this.applyNormalization(state.normalizeAudio);

    if (state.isPlaying) {
      this.armWatchdog(track.source === "local" ? 9000 : 35000);
      try {
        await this.audio.play();
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name;
        if (name === "AbortError") return;
        if (token === this.playToken) {
          this.handlePlaybackFailure("Playback blocked or failed");
        }
      }
    } else {
      this.clearWatchdog();
      this.audio.pause();
      this.crossfadingOut = false;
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
    this.pendingSeek = clamped;
    this.isSeeking = true;
    this.crossfadingOut = false;
    try {
      if (this.audio.readyState >= 1) this.audio.currentTime = clamped;
    } catch {}
    window.setTimeout(() => {
      this.isSeeking = false;
      if (this.pendingSeek === clamped && this.audio.readyState >= 1) {
        try {
          if (Math.abs(this.audio.currentTime - clamped) > 1) {
            this.audio.currentTime = clamped;
          }
        } catch {}
        this.pendingSeek = null;
      }
      this.setVolume(usePlayerStore.getState().volume);
    }, 250);
  }

  public setVolume(v: number) {
    const clamped = Math.max(0, Math.min(1, v));
    this.audio.volume = 1;
    if (this.gainNode && this.ctx && !this.crossfadingOut) {
      this.gainNode.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.01);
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
    this.audio.playbackRate = Math.max(0.5, Math.min(2, rate));
  }

  public destroy() {
    this.clearWatchdog();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.audio.pause();
    try {
      this.ctx?.close();
    } catch {}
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
  if (state.eqBands !== prevStore.eqBands) audioEngine.setEQ(state.eqBands);
  if (state.reverbMix !== prevStore.reverbMix)
    audioEngine.setReverbMix(state.reverbMix);
  if (state.stereoPan !== prevStore.stereoPan)
    audioEngine.setStereoPan(state.stereoPan);
  if (state.playbackRate !== prevStore.playbackRate) {
    audioEngine.setPlaybackRate(state.playbackRate);
  }
  if (state.normalizeAudio !== prevStore.normalizeAudio) {
    audioEngine.applyNormalization(state.normalizeAudio);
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