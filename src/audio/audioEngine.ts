import { noSignal, pickNextIndex, savedHere, shuffleForPlay, songAddress, upNextIndex, usePlayerStore, type PlayerState, type Track } from "../store/player";
import { keepsPitch, rateOf } from "../speed";
import { fetchSongRadio } from "../station";
import { isBlocked } from "../store/blocking";
import { audioWanted, onAudioWanted, publishAudioLevel } from "../monkey-background/renderer/audioLevelBridge";
import { measure, Pulse, shapeAt, type Shape } from "./pulse";
import { LONGEST_SECONDS, readShape } from "./songShape";
import { onMobileData } from "../dataSaver";
import { computerAway } from "../computerAway";
import { useUiStore } from "../store/ui";
import { loudness, watchEnding } from "./silence";
import { dismissToast, pushToast } from "../utils/toast";
import { loadResume, saveResume } from "../resume";
import { createVocalReducer } from "./vocalReducer";
import { repairSong } from "../repair";
import { loadProgress, saveProgress } from "../discover";
import { IOS } from "../platform";
import { LockScreen } from "./lockScreen";
import { noteBook } from "../books";
import { jumpFrom, loadSegments, segmentsOf } from "../segments";
import { trimJump } from "../trim";
import { songAudioOf } from "../songAudio";
import { warm } from "../warm";
import { isSpoken } from "../spoken";
import { playSound } from "../ambient";
import { stillListening } from "../stillListening";
import { tr } from "../i18n";

const EQ_FREQUENCIES = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

type DeckName = "A" | "B";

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
  private samples = new Float32Array(0);
  private pulse = new Pulse();
  /** The measured copy of the song that is playing (iPhone and iPad). */
  private shape: { url: string; shape: Shape } | null = null;
  private shapeUrl = "";
  private shapeReading: AbortController | null = null;
  private rafId: number | null = null;
  private lastTime = 0;
  private currentLoadedUrl = "";
  /** Set while the song has to be fetched again: the place to carry on from. */
  private broken: number | null = null;
  /** Counts loads, so one failure reported twice is only dealt with once. */
  private loadId = 0;
  private failedLoad = -1;
  private standbyLoadedUrl = "";
  private sleepCheckedAt = 0;
  private pendingSeek: number | null = null;
  private isSeeking = false;
  private lockScreen: LockScreen;
  private seekTimer: number | undefined;
  private playToken = 0;
  private spectrumSmooth = new Array(16).fill(0);
  private watchdogTimer: number | null = null;
  private retryCount = 0;
  private consecutiveFailures = 0;
  private vocalReducer: ReturnType<typeof createVocalReducer> | null = null;
  private outputNode: GainNode | null = null;
  private resumeSavedAt = 0;
  private ducked = false;
  private sleepRatio = 1;
  private sleepWarning: { of: number; toast: number } | null = null;
  private fadeRatio = 1;
  private fadeTimer: number | null = null;
  /** Where the stream last broke off, until it has played on past that. */
  private failedAt = 0;
  /** Songs already looked into once since they last played. */
  private looked = new Set<string>();
  /** A new song, counted as played once it is actually heard. */
  private toRecord: Track | null = null;
  private tailAnalyser: AnalyserNode | null = null;
  private crossfadeStarted = false;
  private crossfadeSkipUrl = "";
  private firstLoad = true;
  /** The queue was emptied since the song was loaded. */
  private emptied = false;

  private crossfadeActive = false;
  private crossfadeTimer: number | null = null;
  private crossfadeToken = 0;
  private quietSince: number | null = null;
  private tailData = new Float32Array(32768);

  /**
   * iPhone and iPad stop Web Audio as soon as the screen locks, so there the
   * songs play straight from the audio element unless effects are asked for.
   */
  public readonly direct = IOS && !usePlayerStore.getState().iosEffects;

  constructor() {
    this.deckA = this.createDeck("A");
    this.deckB = this.createDeck("B");
    this.lockScreen = new LockScreen({
      play: () => {
        usePlayerStore.getState().setIsPlaying(true);
        void this.syncPlayback();
      },
      pause: () => {
        usePlayerStore.getState().setIsPlaying(false);
        this.pauseAllDecks();
      },
      previous: () => usePlayerStore.getState().prevTrack(),
      next: () => usePlayerStore.getState().nextTrack(),
      seek: (seconds) => this.seek(seconds),
      skip: (seconds) => this.skip(seconds),
    });
    if (IOS) this.readyForIOS();
  }

  /**
   * iOS lets a player start by itself (the next song, say) only after it has
   * been touched once from a tap, so both are on the first one.
   */
  private readyForIOS() {
    if (typeof document === "undefined") return;
    const bless = () => {
      document.removeEventListener("touchend", bless, true);
      document.removeEventListener("click", bless, true);
      // Played straight, there is only ever one player (see preloadNext).
      for (const deck of this.direct ? [this.deckA] : [this.deckA, this.deckB]) {
        // Loading a player that holds a song would lose its place.
        if (deck.paused && !deck.src) deck.load();
      }
    };
    document.addEventListener("touchend", bless, true);
    document.addEventListener("click", bless, true);
    // Back from a call or another app: wake the mixer if it was left asleep.
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && usePlayerStore.getState().isPlaying && this.asleep()) void this.ctx!.resume().catch(() => {});
    });
    // With effects on: keep sounding when the silent switch is on.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) {
      try {
        session.type = "playback";
      } catch {}
    }
  }

  /**
   * iOS can report some of YouTube's m4a files as twice their length. The
   * song's known length, when that is the case.
   */
  private doubled(): number | null {
    if (!IOS) return null;
    const state = usePlayerStore.getState();
    const known = state.tracks[state.currentIndex]?.duration ?? 0;
    const said = this.activeDeck.duration;
    return known > 30 && Number.isFinite(said) && said > known * 1.6 ? known : null;
  }

  /** Where the song that is loaded has got to, for what must keep step with it. */
  public position(): number | null {
    return this.currentLoadedUrl ? this.activeDeck.currentTime : null;
  }

  private refusedAt = 0;

  /**
   * Whether the browser has been holding sound back since "since": a song it
   * would not start, or a mixer that stays asleep until a tap.
   */
  public heldBack(since: number): boolean {
    return this.refusedAt >= since || (!this.direct && this.asleep());
  }

  /** The browser wants a tap before it will make sound: not a broken song. */
  private needsTap(err: unknown) {
    if ((err as { name?: string })?.name !== "NotAllowedError") return false;
    this.refusedAt = Date.now();
    this.clearWatchdog();
    const state = usePlayerStore.getState();
    state.setBuffering(false, "");
    if (state.isPlaying) {
      state.setIsPlaying(false);
      pushToast(tr("Tap play to start the music."), "info");
    }
    return true;
  }

  /**
   * Phones pause a song by themselves when a call comes in, another app plays or
   * the earphones come out. The buttons must then say paused, so that one tap
   * starts it again.
   */
  private noticeStopped(name: DeckName, el: HTMLAudioElement) {
    if (!window.MonkeyAndroid && !IOS) return;
    const source = el.src;
    window.setTimeout(() => {
      // Our own pauses have long been followed by the state, a new song or the other deck.
      if (name !== this.activeDeckName || el.src !== source) return;
      if (!el.paused || el.ended || el.error || el.readyState < 2) return;
      const state = usePlayerStore.getState();
      if (state.isPlaying) state.setIsPlaying(false);
    }, 500);
  }

  /**
   * Says that a song is being waited for. "stalled" also comes while a song
   * plays on happily from what it already has (often, on an iPhone): nothing is
   * said then.
   */
  private noticeWait(name: DeckName, el: HTMLAudioElement) {
    if (name !== this.activeDeckName) return;
    const state = usePlayerStore.getState();
    if (!state.isPlaying || el.readyState >= 3) return;
    state.setBuffering(true, tr("Loading..."));
    this.armWatchdogForCurrent();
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

    el.addEventListener("pause", () => {
      if (name === this.activeDeckName && this.pendingSeek === null) this.rememberPosition(el);
      this.noticeStopped(name, el);
    });

    el.addEventListener("loadedmetadata", () => {
      if (name === this.activeDeckName) {
        const dur = el.duration;
        usePlayerStore.getState().setDuration(Number.isFinite(dur) ? this.doubled() ?? dur : 0);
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
        // A phone can start a song again by itself, after a call: follow it.
        if ((IOS || window.MonkeyAndroid) && !el.paused && !usePlayerStore.getState().isPlaying) {
          usePlayerStore.getState().setIsPlaying(true);
        }
        // The lock screen shows what the player is really doing.
        this.lockScreen.playing(!el.paused);
        if (this.asleep()) void this.ctx!.resume().catch(() => {});
        this.clearWatchdog();
        this.broken = null;
        if (!this.failedAt) this.retryCount = 0;
        this.consecutiveFailures = 0;
        const playing = usePlayerStore.getState();
        this.looked.delete(playing.tracks[playing.currentIndex]?.id ?? "");
        if (this.toRecord && this.toRecord.audioUrl === this.currentLoadedUrl) {
          usePlayerStore.getState().recordPlay(this.toRecord);
          this.toRecord = null;
        }
        usePlayerStore.getState().setBuffering(false, "");
        this.preloadNext();
      }
    });

    el.addEventListener("waiting", () => this.noticeWait(name, el));
    el.addEventListener("stalled", () => this.noticeWait(name, el));

    el.addEventListener("error", () => {
      if (name !== this.activeDeckName) return;
      this.handlePlaybackFailure();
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
        if (Date.now() - this.resumeSavedAt > 3000) this.rememberPosition(el);
      }

      const cur = el.currentTime || 0;
      // Past the real end of a song iOS believes is twice as long: finish it.
      const real = isActive ? this.doubled() : null;
      if (real !== null && cur > real + 0.5 && !this.isSeeking && !el.paused) el.currentTime = el.duration;

      if (isActive && this.failedAt && cur > this.failedAt + 15) {
        this.failedAt = 0;
        this.retryCount = 0;
      }
      if (isActive && state.singMode && this.vocalReducer?.check()) {
        pushToast(tr("This recording is mono, so the voice cannot be taken out."), "info");
      }
      const dur = real ?? (el.duration || (isActive ? state.duration : 0) || 0);

      if (isActive && dur > 0 && Number.isFinite(dur)) {
        this.lockScreen.position(dur, el.playbackRate, cur);

        const fadeSec = state.crossfadeSeconds;
        if (
          fadeSec > 0 &&
          !this.looping(state) &&
          // Fading needs the mixer: iOS ignores a player's own volume.
          this.ctx !== null &&
          state.isPlaying &&
          !this.crossfadeActive &&
          !this.isSeeking &&
          dur > fadeSec + 3 &&
          // A stop time of your own is where the next song fades in.
          cur >= this.stopsAt(state, dur) - fadeSec &&
          cur < this.stopsAt(state, dur) + 1.5
        ) {
          this.maybeStartCrossfade(fadeSec);
        }
      }

      // Checked here, not in the animation loop, so it also works in the background.
      if (isActive) this.sleepAtChapterEnd(state, cur);
      if (isActive) stillListening();
      if (isActive) this.keepToTimes(el, cur, dur);
      if (isActive) this.skipSilentEnding(el, cur, dur);
      if (isActive) this.skipTalking(el, cur, dur);

      if (isActive) {
        const now = Date.now();
        if (now - this.sleepCheckedAt > 400) {
          this.sleepCheckedAt = now;
          if (state.sleepEndsAt && now < state.sleepEndsAt) {
            const remainingMs = state.sleepEndsAt - now;
            const fadeMs = (state.sleepFadeSeconds || 0) * 1000;
            if (remainingMs <= 60_000 && this.sleepWarning?.of !== state.sleepEndsAt) this.warnOfSleep(state.sleepEndsAt, remainingMs);
            if (fadeMs > 0 && remainingMs <= fadeMs) {
              this.sleepRatio = Math.max(0.001, remainingMs / fadeMs);
              this.setVolume(state.volume);
            }
          }
          if (state.sleepEndsAt && now >= state.sleepEndsAt) {
            state.clearSleepTimer();
            state.setIsPlaying(false);
            this.pauseAllDecks();
            this.endSleepFade();
            publishAudioLevel(0, 0, 0);
            pushToast(tr("Sleep timer ended — playback paused"), "info");
          }
        }
      }
    });

    el.addEventListener("ended", () => {
      if (name !== this.activeDeckName) return;
      if (this.crossfadeActive) {
        if (this.crossfadeStarted) return;
        // The next song was not ready in time: carry on without the fade.
        this.abandonCrossfade();
      }

      const state = usePlayerStore.getState();
      if (state.sleepAtTrackEnd && state.sleepSongsLeft > 1) {
        usePlayerStore.setState({ sleepSongsLeft: state.sleepSongsLeft - 1 });
      } else if (state.sleepAtTrackEnd || state.sleepChapter) {
        this.sleepNow(state);
        return;
      }
      if (state.repeat === "one") {
        el.currentTime = 0;
        void el.play();
        return;
      }

      // Nothing left to play (shuffle and blocked songs are taken into account).
      if (pickNextIndex(state) === null) {
        // The end of a book or an episode is not a call for music.
        if (
          state.autoplayRadio && !state.offlineOnly && !computerAway() && state.tracks.length > 0 &&
          state.tracks[state.currentIndex]?.source !== "podcast"
        ) {
          const lastTrack = state.tracks[state.currentIndex];
          // Finding a station takes a while: anything chosen meanwhile wins.
          const untouched = () => {
            const now = usePlayerStore.getState();
            return (
              now.isPlaying &&
              now.restartEpoch === state.restartEpoch &&
              now.queueEpoch === state.queueEpoch &&
              now.tracks[now.currentIndex]?.id === lastTrack?.id
            );
          };
          state.setBuffering(true, tr("Finding more songs..."));
          // The spinner is ours to clear only while nothing else was chosen.
          const settle = () => {
            const now = usePlayerStore.getState();
            const ours =
              now.restartEpoch === state.restartEpoch &&
              now.queueEpoch === state.queueEpoch &&
              now.tracks[now.currentIndex]?.id === lastTrack?.id;
            if (ours) now.setBuffering(false, "");
          };
          fetchSongRadio(lastTrack, state.tracks)
            .then((found) => {
              settle();
              if (!untouched()) return;
              const now = usePlayerStore.getState();
              // Songs were queued while waiting: play those instead.
              if (pickNextIndex(now) !== null) now.nextTrack();
              else if (!now.playMix(found, true)) now.setIsPlaying(false);
            })
            .catch(() => {
              settle();
              if (untouched()) usePlayerStore.getState().setIsPlaying(false);
            });
        } else {
          state.setIsPlaying(false);
        }
        return;
      }

      state.nextTrack();
    });

    return el;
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

  private rememberPosition(el: HTMLAudioElement) {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    if (!track || el.readyState < 1 || this.currentLoadedUrl !== track.audioUrl) return;
    this.resumeSavedAt = Date.now();
    if (track.source === "radio") return; // live: nowhere to resume
    if (track.source === "podcast") {
      // Each episode keeps its own place; near the end it counts as finished.
      const done = el.duration > 0 && el.duration - el.currentTime < Math.min(60, el.duration * 0.05);
      saveProgress(track.id, done ? -1 : el.currentTime);
      noteBook(track);
    }
    // A song that is nearly over starts again from the top.
    const nearEnd = el.duration > 0 && el.duration - el.currentTime < 5;
    saveResume(track.id, nearEnd ? 0 : el.currentTime);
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
      this.handlePlaybackFailure();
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

  /**
   * The next song could not be faded in. The one playing carries on untouched;
   * the next is tried again in the normal way when this one ends.
   */
  private abandonCrossfade() {
    this.crossfadeSkipUrl = this.standbyLoadedUrl;
    this.cancelCrossfade();
    this.crossfadeStarted = false;
  }

  public cancelCrossfadeIfActive() {
    if (this.crossfadeActive) this.cancelCrossfade();
  }

  private maybeStartCrossfade(fadeSec: number) {
    const state = usePlayerStore.getState();
    // Sleeping at a chapter's end comes before this song is over: nothing follows.
    if (state.repeat === "one" || state.sleepAtTrackEnd || state.sleepChapter) return;
    if (state.tracks.length <= 1) return;

    const nextIndex = upNextIndex(state);
    if (nextIndex === null) return;
    const nextTrack = state.tracks[nextIndex];
    if (!nextTrack || nextTrack.audioUrl === this.currentLoadedUrl) return;
    if ((state.offlineOnly || computerAway()) && !savedHere(state, nextTrack)) return;
    // Spoken words are not laid over one another.
    if (nextTrack.source === "podcast" || state.tracks[state.currentIndex]?.source === "podcast") return;
    if (nextTrack.audioUrl === this.crossfadeSkipUrl) return;

    this.startCrossfade(nextTrack, nextIndex, fadeSec);
  }

  private startCrossfade(nextTrack: Track, nextIndex: number, fadeSec: number) {
    if (!this.ctx || !this.standbyDeckGain || !this.activeDeckGain) return;
    const standby = this.standbyDeck;
    const token = ++this.crossfadeToken;
    this.crossfadeActive = true;
    this.crossfadeStarted = false;

    const now = this.ctx.currentTime;
    this.activeDeckGain.gain.cancelScheduledValues(now);
    this.activeDeckGain.gain.setValueAtTime(1, now);
    this.standbyDeckGain.gain.cancelScheduledValues(now);
    this.standbyDeckGain.gain.setValueAtTime(0, now);

    const giveUp = () => {
      standby.removeEventListener("error", onError);
      if (token !== this.crossfadeToken) return;
      this.abandonCrossfade();
      // If the old song finished in the meantime, move on now.
      if (this.activeDeck.ended) this.activeDeck.dispatchEvent(new Event("ended"));
    };
    const onError = () => giveUp();
    standby.addEventListener("error", onError, { once: true });

    const reusePreloaded =
      this.standbyLoadedUrl === nextTrack.audioUrl && standby.readyState >= 2;

    if (!reusePreloaded) {
      standby.src = songAddress(nextTrack.audioUrl);
      standby.load();
    }
    this.standbyLoadedUrl = nextTrack.audioUrl;

    const playStandby = () => {
      if (token !== this.crossfadeToken || !this.ctx) return;

      // It fades in from where you like it to start.
      const from = usePlayerStore.getState().songTrims[nextTrack.id]?.start;
      if (from && from < standby.duration - 2) standby.currentTime = from;

      const t0 = this.ctx.currentTime;
      this.activeDeckGain?.gain.linearRampToValueAtTime(0, t0 + fadeSec);
      this.standbyDeckGain?.gain.linearRampToValueAtTime(1, t0 + fadeSec);

      void standby
        .play()
        .then(() => {
          if (token !== this.crossfadeToken) return;
          this.crossfadeStarted = true;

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
            this.loadId += 1;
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

            this.lockScreen.label(nextTrack);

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
        .catch(giveUp);
    };

    if (standby.readyState >= 2) {
      playStandby();
    } else {
      standby.addEventListener("canplay", playStandby, { once: true });
    }
  }

  private handlePlaybackFailure() {
    // The player element and play() both report the same broken stream.
    if (this.failedLoad === this.loadId) return;
    this.failedLoad = this.loadId;
    this.clearWatchdog();
    const state = usePlayerStore.getState();
    state.setBuffering(false, "");
    this.cancelCrossfade();

    const deck = this.activeDeck;
    const at = deck.currentTime || this.pendingSeek || 0;
    // Whatever happens next, this has to be fetched again before it can play.
    this.broken = at;
    // Paused: nothing may start by itself. It is loaded again when play is pressed.
    if (!state.isPlaying) return;
    if (this.retryCount < 1) {
      this.retryCount += 1;
      state.setBuffering(true, tr("Loading..."));
      const url = this.currentLoadedUrl;
      window.setTimeout(() => {
        const now = usePlayerStore.getState();
        // Already reloaded, paused, or another song (or none) by now.
        if (this.broken === null || !now.isPlaying || url !== this.currentLoadedUrl) return;
        if (now.tracks[now.currentIndex]?.audioUrl !== url) return;
        try {
          this.reload(deck, now.tracks[now.currentIndex].source === "radio");
          const load = this.loadId;
          void deck.play().catch((err: unknown) => {
            // Pausing interrupts play(): that is not a failure.
            if ((err as { name?: string })?.name === "AbortError" || this.needsTap(err)) return;
            if (load === this.loadId) this.handlePlaybackFailure();
          });
        } catch {
          this.skipAfterFailure();
        }
      }, 700);
      return;
    }
    void this.repairOrSkip();
  }

  /** Before giving up on a song: wait out a slow download, or find another copy. */
  private async repairOrSkip() {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    if (!track || track.source !== "youtube" || this.looked.has(track.id) || !navigator.onLine || computerAway()) {
      this.skipAfterFailure();
      return;
    }
    this.looked.add(track.id);
    state.setBuffering(true, tr("Still looking for this song..."));
    const load = this.loadId;
    const outcome = await repairSong(track);
    const now = usePlayerStore.getState();
    const stillHere = now.tracks[now.currentIndex]?.id === track.id;
    if (outcome.kind === "replaced") {
      // Mended wherever it is saved, even if something else is playing by now.
      this.retryCount = 0;
      if (stillHere) this.failedAt = 0;
      now.replaceTrack(track.id, outcome.track);
      pushToast(tr("\"{title}\" was unavailable, so another copy of it took its place", { title: track.title }), "info");
      return;
    }
    // Something else was chosen, or it was loaded again, while looking.
    if (!stillHere || load !== this.loadId) return;
    now.setBuffering(false, "");
    if (!now.isPlaying) return;
    if (outcome.kind === "works") {
      this.reload(this.activeDeck, false);
      const again = this.loadId;
      void this.activeDeck.play().catch((err: unknown) => {
        if ((err as { name?: string })?.name === "AbortError" || this.needsTap(err)) return;
        if (again === this.loadId) this.handlePlaybackFailure();
      });
      return;
    }
    this.skipAfterFailure();
  }

  /** Fetches the song that failed again, from where it was. */
  private reload(deck: HTMLAudioElement, live: boolean) {
    const at = this.broken ?? 0;
    this.broken = null;
    if (!live && at > 3) {
      this.failedAt = at;
      this.pendingSeek = at;
    }
    deck.pause();
    this.loadId += 1;
    deck.src = songAddress(this.currentLoadedUrl);
    deck.load();
    this.armWatchdogForCurrent();
  }

  /** No signal and the song is not on the device: go to one that is. */
  private playDownloads(): boolean {
    const state = usePlayerStore.getState();
    const current = state.tracks[state.currentIndex];
    const saved = (t: Track | undefined) => Boolean(t && savedHere(state, t));
    // A saved song that fails has some other trouble.
    if (saved(current)) return false;
    const next = pickNextIndex({ ...state, repeat: "all" });
    if (next !== null && saved(state.tracks[next])) {
      usePlayerStore.setState({ currentIndex: next, progress: 0, isPlaying: true, buffering: true, bufferingText: tr("Loading...") });
    } else {
      // Music only: downloaded chapters and episodes are not shuffled into it.
      const downloads = Object.values(state.offlineTracks).filter((t) => !isSpoken(t) && !isBlocked(t, state));
      if (!downloads.length) return false;
      state.replaceQueueAndPlay(shuffleForPlay(downloads), 0, true);
    }
    pushToast(tr("No signal: playing your downloads"), "info");
    return true;
  }

  private skipAfterFailure() {
    const state = usePlayerStore.getState();
    this.retryCount = 0;
    this.failedAt = 0;
    this.pendingSeek = null;
    state.setBuffering(false, "");
    if (noSignal() && this.playDownloads()) return;
    this.consecutiveFailures += 1;

    // An imported playlist can hold several dead songs in a row.
    if (this.consecutiveFailures >= 5) {
      this.consecutiveFailures = 0;
      state.setIsPlaying(false);
      this.pauseAllDecks();
      pushToast(tr("Stopped after 5 failed songs. Check your connection."), "warn");
      publishAudioLevel(0, 0, 0);
      return;
    }

    const next = upNextIndex(state);
    if (state.tracks.length > 1 && next !== null && next !== state.currentIndex) {
      pushToast(tr("Skipping unavailable track..."), "warn");
      state.nextTrack();
    } else {
      pushToast(tr("Could not play this track. Try another source."), "warn");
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


  public async unlock() {
    this.ensureGraph();
    if (this.asleep()) await this.ctx!.resume();
  }

  /**
   * Whether the mixer has stopped. An iPhone calls it "interrupted", not
   * "suspended", after a phone call or another app took the sound.
   */
  private asleep() {
    const state = this.ctx?.state as string | undefined;
    return state === "suspended" || state === "interrupted";
  }

  /**
   * With the song going straight to the speaker there is nothing to listen to,
   * so the background follows a measured copy of it (see songShape).
   */
  private startPulse() {
    if (this.rafId !== null) return;
    const tick = (now: number) => {
      // Nothing on screen moves to the music: stop until something does.
      if (!audioWanted()) {
        this.rafId = null;
        return;
      }
      const state = usePlayerStore.getState();
      const deck = this.activeDeck;
      if (!state.isPlaying || deck.paused) {
        publishAudioLevel(0, 0, 0);
        // Paused: said once, and nothing more until it plays again.
        this.rafId = state.isPlaying ? requestAnimationFrame(tick) : null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      this.readSong(deck, state);
      if (this.shape && this.shape.url === deck.currentSrc) {
        const heard = shapeAt(this.shape.shape, deck.currentTime);
        const sens = Math.min(1.35, state.fluidSensitivity ?? 1);
        publishAudioLevel(heard.level * sens, heard.bass * sens, heard.onset * sens);
        return;
      }
      // Until the song has been read, or when it cannot be: a slow breathing
      // that does not pretend to have heard a beat.
      publishAudioLevel(0.22 + 0.08 * Math.sin(now / 1100), 0.12 + 0.08 * Math.sin(now / 700), 0);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private readSong(deck: HTMLAudioElement, state: ReturnType<typeof usePlayerStore.getState>) {
    const url = deck.currentSrc;
    // Only for the full screen view, while it can be seen: it costs a second read.
    if (!url || url === this.shapeUrl || !useUiStore.getState().nowPlayingOpen || document.hidden || !audioWanted()) return;
    if (Number.isNaN(deck.duration)) return;
    this.shapeUrl = url;
    this.shapeReading?.abort();
    this.shape = null;
    const saving = state.dataSaver === "always" || (state.dataSaver === "mobile" && onMobileData());
    if (saving || state.tracks[state.currentIndex]?.source === "radio" || !(deck.duration <= LONGEST_SECONDS)) return;
    const reading = new AbortController();
    this.shapeReading = reading;
    void readShape(url, reading.signal).then((shape) => {
      if (shape && !reading.signal.aborted) this.shape = { url, shape };
    });
  }

  private ensureGraph() {
    if (this.direct) return this.startPulse();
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
    this.vocalReducer = createVocalReducer(this.ctx);
    this.deckGainA.connect(this.vocalReducer.input);
    this.deckGainB.connect(this.vocalReducer.input);
    this.vocalReducer.output.connect(this.eqFilters[0]);
    this.vocalReducer.setEnabled(initial.singMode);

    for (let i = 0; i < this.eqFilters.length - 1; i++) {
      this.eqFilters[i].connect(this.eqFilters[i + 1]);
    }
    const lastEq = this.eqFilters[this.eqFilters.length - 1];
    lastEq.connect(this.compressorNode);
    this.compressorNode.connect(this.analyser);
    this.tailAnalyser = this.ctx.createAnalyser();
    this.tailAnalyser.fftSize = 32768;
    this.compressorNode.connect(this.tailAnalyser);

    this.analyser.connect(this.dryGain);
    this.analyser.connect(this.convolverNode);
    this.convolverNode.connect(this.wetGain);

    this.dryGain.connect(this.pannerNode);
    this.wetGain.connect(this.pannerNode);
    this.pannerNode.connect(this.masterGain);
    this.outputNode = this.ctx.createGain();
    this.masterGain.connect(this.outputNode);
    this.outputNode.connect(this.ctx.destination);
    this.setMono(initial.monoAudio);

    this.freqData = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
    this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.applyNormalization(initial.normalizeAudio);
    this.lastTime = performance.now();
    this.startLoop();
  }

  /** Starts the loop again after it rested (music resumed, or something wants it). */
  public wake() {
    if (this.rafId !== null) return;
    if (this.direct) this.startPulse();
    else if (this.analyser) this.startLoop();
  }

  private startLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    const tick = (now: number) => {
      // Nothing on screen moves to the music: stop listening until something does.
      if (!audioWanted()) {
        this.rafId = null;
        return;
      }
      this.rafId = requestAnimationFrame(tick);
      if (!this.analyser || !this.freqData || !this.timeData) return;

      const dt = Math.min(0.1, (now - this.lastTime) / 1000);
      this.lastTime = now;

      const state = usePlayerStore.getState();
      if (!state.isPlaying || this.activeDeck.paused) {
        for (let b = 0; b < this.spectrumSmooth.length; b++) this.spectrumSmooth[b] *= 0.82;
        publishAudioLevel(0, 0, 0, this.spectrumSmooth);
        // Paused and the bars have come down: rest until it plays again.
        if (!state.isPlaying && this.spectrumSmooth.every((v) => v < 0.01) && this.rafId !== null) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
        }
        return;
      }

      this.analyser.getByteFrequencyData(this.freqData);
      this.analyser.getByteTimeDomainData(this.timeData);

      const sampleRate = this.ctx?.sampleRate ?? 44100;
      const binHz = sampleRate / this.analyser.fftSize;

      if (this.samples.length !== this.timeData.length) this.samples = new Float32Array(this.timeData.length);
      for (let i = 0; i < this.timeData.length; i++) this.samples[i] = (this.timeData[i] - 128) / 128;
      const [rms, bassRms] = measure(this.samples, sampleRate);
      const heard = this.pulse.next(rms, bassRms, dt);

      // Sixteen slices from low to high, for the bars and the background scenes.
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

      const sens = state.fluidSensitivity ?? 1;
      publishAudioLevel(
        heard.level * Math.min(1.35, sens),
        heard.bass * Math.min(1.35, sens),
        heard.onset * sens,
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

  public setSingMode(on: boolean) {
    this.vocalReducer?.setEnabled(on);
  }

  public setMono(on: boolean) {
    if (!this.outputNode) return;
    this.outputNode.channelCount = on ? 1 : 2;
    this.outputNode.channelCountMode = on ? "explicit" : "max";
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
      this.emptied = true;
      this.pauseAllDecks();
      this.cancelCrossfade();
      state.setBuffering(false, "");
      publishAudioLevel(0, 0, 0);
      return;
    }

    // Offline Only: a new song that is not on the device is not fetched at all.
    // The same while the computer is out of reach.
    if ((state.offlineOnly || computerAway()) && this.currentLoadedUrl !== track.audioUrl && !savedHere(state, track)) {
      this.cancelCrossfade();
      this.clearWatchdog();
      this.pauseAllDecks();
      this.currentLoadedUrl = "";
      this.standbyLoadedUrl = "";
      this.toRecord = null;
      publishAudioLevel(0, 0, 0);
      state.setBuffering(false, "");
      if (state.isPlaying) {
        state.setIsPlaying(false);
        pushToast(
          state.offlineOnly
            ? tr("Not downloaded. Turn off Offline Only to stream it.")
            : tr("Your computer can't be reached, and this song is not on this device."),
          "warn"
        );
      }
      return;
    }

    this.ensureGraph();
    if (state.isPlaying && this.asleep()) void this.ctx!.resume().catch(() => {});
    const token = ++this.playToken;
    const deck = this.activeDeck;
    // Picked again after the queue was emptied, it starts from the top. (Undo
    // brings the queue back without asking to play, and carries on where it was.)
    const trackChanged = this.currentLoadedUrl !== track.audioUrl || (this.emptied && state.buffering);
    this.emptied = false;

    if (trackChanged) {
      // The length on screen belongs to the song before until this one says its own.
      usePlayerStore.setState({ duration: 0 });
      this.cancelCrossfade();
      this.currentLoadedUrl = track.audioUrl;
      this.standbyLoadedUrl = "";
      // The first song after opening carries on from the position on screen.
      // (Restarting or picking it again sets that back to zero.)
      const resumeAt = this.firstLoad && loadResume(track.id) > 0 ? state.progress : 0;
      this.firstLoad = false;
      this.pendingSeek = resumeAt > 0 ? resumeAt : null;
      // Podcast episodes always carry on where you left them.
      const heard = track.source === "podcast" ? loadProgress()[track.id] : 0;
      if (heard > 5) this.pendingSeek = heard;
      this.retryCount = 0;
      this.failedAt = 0;
      this.broken = null;
      this.crossfadeSkipUrl = "";
      this.vocalReducer?.newSong();
      this.clearWatchdog();
      this.pauseAllDecks();

      this.loadId += 1;
      deck.src = songAddress(track.audioUrl);
      deck.load();

      if (this.ctx && this.activeDeckGain && this.standbyDeckGain) {
        const now = this.ctx.currentTime;
        this.activeDeckGain.gain.cancelScheduledValues(now);
        this.activeDeckGain.gain.setValueAtTime(1, now);
        this.standbyDeckGain.gain.cancelScheduledValues(now);
        this.standbyDeckGain.gain.setValueAtTime(0, now);
      }

      this.toRecord = track;

      if (state.isPlaying) {
        state.setBuffering(true, tr("Loading..."));
      }
    } else if (state.isPlaying && this.broken !== null) {
      // Asked for again: it gets its retry again.
      this.retryCount = 0;
      this.reload(deck, track.source === "radio");
    }

    this.lockScreen.label(track);
    this.lockScreen.playing(state.isPlaying);

    this.setVolume(state.volume);
    this.setEQ(state.eqBands);
    this.setReverbMix(state.reverbMix);
    this.setStereoPan(state.stereoPan);
    this.setPlaybackRate(rateOf(state));
    this.applyNormalization(state.normalizeAudio);

    if (state.isPlaying) {
      this.armWatchdog(track.source === "local" ? 9000 : 35000);
      try {
        await deck.play();
        // Already playing: no "playing" event will come to clear the spinner.
        if (!trackChanged && token === this.playToken && deck.readyState >= 3) state.setBuffering(false, "");
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name;
        if (name === "AbortError") return;
        if (token === this.playToken && !this.needsTap(err)) {
          this.handlePlaybackFailure();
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

  /** Fetches the song after this one, so it starts at once. */
  private preloadNext() {
    const state = usePlayerStore.getState();
    if (!state.preloadNext || this.crossfadeActive || state.repeat === "one") return;
    const index = upNextIndex(state);
    const next = index === null ? null : state.tracks[index];
    // Played straight (iPhone), a second player holding the next song is taken
    // for the one playing: the lock screen and earphone taps then go wrong. The
    // computer fetches the song ahead instead.
    if (this.direct) return warm(next ?? undefined);
    // Live radio is not preloaded: it would start playing from stale audio.
    if (!next?.audioUrl || next.source === "radio") return;
    if ((state.offlineOnly || computerAway()) && !savedHere(state, next)) return;
    if (next.audioUrl === this.currentLoadedUrl || next.audioUrl === this.standbyLoadedUrl) return;
    const standby = this.standbyDeck;
    try {
      standby.src = songAddress(next.audioUrl);
      standby.load();
      this.standbyLoadedUrl = next.audioUrl;
    } catch {}
  }

  /** The start and stop times you set for this song. */
  private keepToTimes(el: HTMLAudioElement, position: number, duration: number) {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    if (!track || track.source === "radio" || !state.isPlaying || el.paused) return;
    if (this.isSeeking || this.pendingSeek !== null || this.crossfadeActive) return;
    // Not yet the song on screen: its times would be someone else's.
    if (this.currentLoadedUrl !== track.audioUrl) return;
    const loop = state.loop;
    // A part marked in another song is done with.
    if (loop && loop.id !== track.id) state.setLoop(null);
    // Only on reaching the end of the part: seeking well past it leaves it.
    else if (loop && loop.to !== null && position >= loop.to && position < loop.to + 2) {
      el.currentTime = loop.from;
      return;
    }
    const to = trimJump(state.songTrims[track.id], position, duration);
    if (to !== null) el.currentTime = to;
  }

  /** Jumps over the talking in a music video, when that is switched on. */
  private skipTalking(el: HTMLAudioElement, position: number, duration: number) {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    // The song's own audio has no talking, and the video's marks do not fit it.
    if (!state.skipTalking || !track || (track.source && track.source !== "youtube") || songAudioOf(track)) return;
    loadSegments(track.id);
    if (!state.isPlaying || el.paused || this.isSeeking || this.pendingSeek !== null || this.crossfadeActive) return;
    // Not yet the song on screen: its parts would be someone else's.
    if (this.currentLoadedUrl !== track.audioUrl) return;
    const to = jumpFrom(segmentsOf(track.id), position, duration);
    if (to !== null) el.currentTime = to;
  }

  private looping(state: ReturnType<typeof usePlayerStore.getState>) {
    return state.loop?.to != null && state.loop.id === state.tracks[state.currentIndex]?.id;
  }

  private stopsAt(state: ReturnType<typeof usePlayerStore.getState>, duration: number) {
    const end = state.songTrims[state.tracks[state.currentIndex]?.id ?? ""]?.end;
    return end && end < duration - 1 ? end : duration;
  }

  private skipSilentEnding(el: HTMLAudioElement, position: number, duration: number) {
    const state = usePlayerStore.getState();
    const track = state.tracks[state.currentIndex];
    const listening =
      state.skipSilence && state.isPlaying && !el.paused && !this.isSeeking && !this.crossfadeActive &&
      track?.source !== "radio" && !this.looping(state) && this.tailAnalyser && this.ctx?.state === "running";
    if (!listening) {
      this.quietSince = null;
      return;
    }
    this.tailAnalyser!.getFloatTimeDomainData(this.tailData);
    const ending = watchEnding(this.quietSince, loudness(this.tailData), position, duration);
    this.quietSince = ending.since;
    // Jumping to the end lets the usual end-of-song rules decide what is next.
    if (ending.skip) {
      this.quietSince = null;
      el.currentTime = duration;
    }
  }

  /** The sleep timer's end of a song or chapter: the sounds under it end too. */
  private sleepNow(state: PlayerState) {
    state.clearSleepTimer();
    state.setIsPlaying(false);
    playSound(null);
    publishAudioLevel(0, 0, 0);
    pushToast(tr("Sleep timer ended — playback paused"), "info");
  }

  private sleepAtChapterEnd(state: PlayerState, at: number) {
    const chapter = state.sleepChapter;
    if (!chapter) return;
    // Another song was put on: the wish was about the one before.
    if (state.tracks[state.currentIndex]?.id !== chapter.id) return state.clearSleepTimer();
    if (at < chapter.at - 0.2 || this.isSeeking || this.pendingSeek !== null) return;
    this.sleepNow(state);
    this.pauseAllDecks();
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const state = usePlayerStore.getState();
    // Keys, gestures and the lock screen ask too: a live station stays live.
    if (state.tracks[state.currentIndex]?.source === "radio" && seconds > 0) return;
    const max = state.duration > 0 ? state.duration : seconds;
    const clamped = Math.max(0, Math.min(max, seconds));
    state.moveSleepChapter(clamped);
    state.setProgress(clamped);
    this.pendingSeek = clamped;
    if (this.broken !== null) this.broken = clamped;
    this.isSeeking = true;
    this.cancelCrossfade();
    const deck = this.activeDeck;
    try {
      if (deck.readyState >= 1) deck.currentTime = clamped;
    } catch {}
    // A newer seek takes over from the one still settling.
    window.clearTimeout(this.seekTimer);
    this.seekTimer = window.setTimeout(() => {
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

  /** Back or forward by some seconds: presses add up while the last is loading. */
  public skip(seconds: number) {
    this.seek(Math.max(0, usePlayerStore.getState().progress + seconds));
  }

  /** Turns the music down while the DJ is talking. */
  public duck(on: boolean) {
    this.ducked = on;
    this.setVolume(usePlayerStore.getState().volume);
  }

  /** A minute before the timer stops the music, an offer of more time. */
  private warnOfSleep(endsAt: number, left: number) {
    const add = () => usePlayerStore.getState().extendSleepTimer(15);
    const toast = pushToast(tr("The music stops in a minute"), "info", { label: tr("+15 min"), run: add }, left);
    this.sleepWarning = { of: endsAt, toast };
  }

  /** The offer goes when the timer it was about does. */
  public endSleepWarning() {
    if (this.sleepWarning) dismissToast(this.sleepWarning.toast);
    this.sleepWarning = null;
  }

  public endSleepFade() {
    this.sleepRatio = 1;
    this.setVolume(usePlayerStore.getState().volume);
  }

  /** Rises from nearly silent to your own volume, without changing the setting. */
  public fadeIn(seconds: number) {
    this.stopFade();
    this.fadeRatio = 0.06;
    this.setVolume(usePlayerStore.getState().volume);
    const started = Date.now();
    this.fadeTimer = window.setInterval(() => {
      this.fadeRatio = Math.min(1, 0.06 + (0.94 * (Date.now() - started)) / (seconds * 1000));
      this.setVolume(usePlayerStore.getState().volume);
      if (this.fadeRatio >= 1) this.stopFade();
    }, 500);
  }

  private stopFade() {
    if (this.fadeTimer !== null) window.clearInterval(this.fadeTimer);
    this.fadeTimer = null;
    this.fadeRatio = 1;
  }

  public setVolume(v: number) {
    const clamped = Math.max(0, Math.min(1, v)) * (this.ducked ? 0.3 : 1) * this.sleepRatio * this.fadeRatio;
    this.deckA.volume = 1;
    this.deckB.volume = 1;
    // Without the mixer an iPhone ignores a level, but it does obey "muted".
    if (this.direct) this.deckA.muted = this.deckB.muted = clamped === 0;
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

  public setPlaybackRate(rate: number, keepPitch = keepsPitch(usePlayerStore.getState())) {
    if (!Number.isFinite(rate)) return;
    const clamped = Math.max(0.5, Math.min(2, rate));
    // The default too: loading a song resets the speed to it.
    for (const deck of [this.deckA, this.deckB]) {
      deck.defaultPlaybackRate = clamped;
      deck.playbackRate = clamped;
      deck.preservesPitch = keepPitch;
    }
  }

  public keepPlace() {
    if (this.pendingSeek === null) this.rememberPosition(this.activeDeck);
  }

  public destroy() {
    // Closing the app: record the exact spot before playback stops.
    if (this.pendingSeek === null) this.rememberPosition(this.activeDeck);
    this.clearWatchdog();
    this.cancelCrossfade();
    window.clearTimeout(this.seekTimer);
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.pauseAllDecks();
    this.stopFade();
    try { this.ctx?.close(); } catch {}
    delete window.__monkeyAudioEngine;
  }
}

declare global {
  interface Window {
    __monkeyAudioEngine?: AudioEngine;
  }
}

export const audioEngine =
  window.__monkeyAudioEngine ?? (window.__monkeyAudioEngine = new AudioEngine());

if (typeof window !== "undefined") {
  onAudioWanted(() => audioEngine.wake());
  window.addEventListener("beforeunload", () => audioEngine.destroy());
  // iPhones do not send "beforeunload": keep the place in the song on the way out.
  window.addEventListener("pagehide", () => audioEngine.keepPlace());
}

let prevStore = usePlayerStore.getState();
usePlayerStore.subscribe((state) => {
  if (state.volume !== prevStore.volume) audioEngine.setVolume(state.volume);
  // Cancelling or changing a sleep timer mid fade-out brings the volume back.
  if (prevStore.sleepEndsAt && state.sleepEndsAt !== prevStore.sleepEndsAt) {
    audioEngine.endSleepFade();
    audioEngine.endSleepWarning();
  }
  if (state.eqBands !== prevStore.eqBands) audioEngine.setEQ(state.eqBands);
  if (state.singMode !== prevStore.singMode) audioEngine.setSingMode(state.singMode);
  if (state.monoAudio !== prevStore.monoAudio) audioEngine.setMono(state.monoAudio);
  if (state.reverbMix !== prevStore.reverbMix) audioEngine.setReverbMix(state.reverbMix);
  if (state.stereoPan !== prevStore.stereoPan) audioEngine.setStereoPan(state.stereoPan);
  const rate = rateOf(state);
  if (rate !== rateOf(prevStore) || keepsPitch(state) !== keepsPitch(prevStore)) audioEngine.setPlaybackRate(rate);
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
  if (playChanged && state.isPlaying) audioEngine.wake();
  if (restartRequested) {
    audioEngine.seek(0);
    if (state.isPlaying) void audioEngine.syncPlayback();
  } else if (trackChanged || playChanged) {
    void audioEngine.syncPlayback();
  }
});