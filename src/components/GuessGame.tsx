import { useCallback, useEffect, useRef, useState } from "react";
import { Gamepad2, Loader2, RotateCcw, SkipForward } from "lucide-react";
import { savedHere, songAddress, usePlayerStore, type Track } from "../store/player";
import { useUiStore } from "../store/ui";
import { knownTracks } from "../store/library";
import { artistName, isBlocked } from "../store/blocking";
import { CHOICES, CLIP_SECONDS, clipStart, quizPool, quizRound } from "../quiz";
import { Modal } from "./Modal";
import { useQuietPlayer } from "../useQuietPlayer";
import { scoped } from "../profiles";
import { tr } from "../i18n";

const BEST_KEY = scoped("monkey-quiz-best");
/** The first play of a song may have to fetch all of it. */
const LOAD_PATIENCE_MS = 45_000;

export function GuessGame() {
  const open = useUiStore((s) => s.gameOpen);
  return open ? <Game /> : null;
}

function savedBest() {
  try {
    return Number(window.localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
}

function yourSongs() {
  const state = usePlayerStore.getState();
  return quizPool(
    [...knownTracks(state).values()].filter(
      (t) => !isBlocked(t, state) && (!state.offlineOnly || savedHere(state, t))
    )
  );
}

type Clip = "loading" | "playing" | "stopped" | "failed";

function Game() {
  const [pool] = useState(yourSongs);
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const asked = useRef(new Set<string>());
  const [round, setRound] = useState(() => quizRound(pool, new Set()));
  const [picked, setPicked] = useState<Track | null>(null);
  const [clip, setClip] = useState<Clip>("loading");
  const [score, setScore] = useState({ right: 0, played: 0, streak: 0 });
  const [best, setBest] = useState(savedBest);
  const audio = useRef<HTMLAudioElement | null>(null);
  const start = useRef(0);

  const play = useCallback(() => {
    const el = audio.current;
    if (!el) return;
    el.currentTime = start.current;
    // An answer about a clip that has been left behind changes nothing.
    const now = (next: Clip) => () => {
      if (audio.current === el) setClip(next);
    };
    // A phone may want a press first: the button is there for that.
    el.play().then(now("playing"), now("stopped"));
  }, []);

  // A clip that hangs must not leave the round stuck.
  useEffect(() => {
    if (clip !== "loading" && clip !== "playing") return;
    const timer = window.setTimeout(
      () => {
        audio.current?.pause();
        setClip(clip === "loading" ? "failed" : "stopped");
      },
      clip === "loading" ? LOAD_PATIENCE_MS : (CLIP_SECONDS + 8) * 1000
    );
    return () => window.clearTimeout(timer);
  }, [clip, round]);

  // The music you were listening to waits while you play, then carries on.
  useQuietPlayer(audio);

  useEffect(() => {
    if (!round) return;
    const el = new Audio();
    audio.current = el;
    start.current = 0;
    el.volume = usePlayerStore.getState().volume;
    el.onloadedmetadata = () => {
      start.current = clipStart(el.duration);
      play();
    };
    el.ontimeupdate = () => {
      if (el.currentTime >= start.current + CLIP_SECONDS) el.pause();
    };
    el.onpause = () => setClip((now) => (now === "failed" ? now : "stopped"));
    el.onerror = () => setClip("failed");
    el.src = songAddress(round.answer.audioUrl);
    return () => {
      el.onpause = el.onerror = el.ontimeupdate = el.onloadedmetadata = null;
      el.pause();
      el.removeAttribute("src");
      el.load();
    };
  }, [round, play]);

  function guess(choice: Track) {
    if (!round || picked) return;
    setPicked(choice);
    const right = choice.id === round.answer.id;
    const streak = right ? score.streak + 1 : 0;
    setScore({ right: score.right + (right ? 1 : 0), played: score.played + 1, streak });
    if (streak > best) {
      setBest(streak);
      try {
        window.localStorage.setItem(BEST_KEY, String(streak));
      } catch {}
    }
  }

  function next() {
    if (round) asked.current.add(round.answer.id);
    setPicked(null);
    setClip("loading");
    setRound(quizRound(pool, asked.current));
  }

  return (
    <Modal title={tr("Guess the Song")} icon={<Gamepad2 size={20} />} onClose={() => useUiStore.getState().setGameOpen(false)}>
      {!round ? (
        <p className="sheet-note">
          {offlineOnly
            ? tr("Offline Only is on: download at least {choices} different songs to play.", { choices: CHOICES })
            : tr("Play or like at least {choices} different songs, then come back for a round.", { choices: CHOICES })}
        </p>
      ) : (
        <>
          <p className="sheet-note">
            {tr("{right} of {played} right · streak {streak} · best streak {best}", { right: score.right, played: score.played, streak: score.streak, best })}
          </p>
          <div className="quiz-clip">
            {clip === "loading" ? (
              <span role="status">
                <Loader2 size={16} className="spin" /> {tr("Getting the song ready...")}
              </span>
            ) : clip === "failed" ? (
              <span role="status">{tr("That one would not load.")}</span>
            ) : (
              <button className="btn-glass pill" onClick={play} disabled={clip === "playing"}>
                <RotateCcw size={14} /> {clip === "playing" ? tr("Listen...") : tr("Play the clip")}
              </button>
            )}
          </div>
          <div className="quiz-choices">
            {round.choices.map((choice) => {
              const mark = !picked ? "" : choice.id === round.answer.id ? "right" : choice.id === picked.id ? "wrong" : "";
              return (
                <button key={choice.id} className={`btn-glass quiz-choice ${mark}`} disabled={Boolean(picked)} onClick={() => guess(choice)}>
                  <span className="ellipsis">{choice.title}</span>
                  <small className="ellipsis">{artistName(choice.artist)}</small>
                </button>
              );
            })}
          </div>
          {picked && (
            <div role="status" className="sheet-status">
              {picked.id === round.answer.id ? tr("Right!") : tr("It was \"{title}\".", { title: round.answer.title })}
            </div>
          )}
          {(picked || clip === "failed") && (
            <button className="pill pill-primary" style={{ alignSelf: "flex-start" }} onClick={next}>
              <SkipForward size={14} fill="#0a0a0f" /> {tr("Next song")}
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
