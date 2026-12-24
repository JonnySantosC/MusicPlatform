// Make one mix out of two people's taste by swapping a code.
import { stillWanted } from "../stillWanted";
import { useEffect, useRef, useState } from "react";
import { Blend, Copy, ListMusic, Loader2, Share2 } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { knownTracks } from "../store/library";
import { isBlocked } from "../store/blocking";
import { blendMix, blendPerson, blendTarget, MAX_CODE, myTaste, readTasteCode, sharedArtists, tasteCode, tasteMatch } from "../blend";
import { freshPicks } from "../picking";
import { fetchRadio } from "../radio";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { Modal } from "./Modal";
import { scoped } from "../profiles";
import { tr, said } from "../i18n";

const NAME_KEY = scoped("monkey-blend-name");
const ID_KEY = scoped("monkey-blend-id");
/** Person → the playlist made for them. */
const MADE_KEY = scoped("monkey-blend-lists");

function myId() {
  const fresh = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    const saved = window.localStorage.getItem(ID_KEY);
    if (saved) return saved;
    window.localStorage.setItem(ID_KEY, fresh);
  } catch {}
  return fresh;
}

function madeBefore(): Record<string, string> {
  try {
    const saved = JSON.parse(window.localStorage.getItem(MADE_KEY) ?? "{}");
    return saved && typeof saved === "object" ? saved : {};
  } catch {
    return {};
  }
}

export function BlendModal() {
  const blend = useUiStore((s) => s.blend);
  // A code shared from another app replaces what is in the window.
  return blend ? <Sheet key={blend.code} initial={blend.code} /> : null;
}

function savedName() {
  try {
    return window.localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

function Sheet({ initial }: { initial: string }) {
  const [name, setName] = useState(savedName);
  const [mine, setMine] = useState("");
  const [theirs, setTheirs] = useState(initial);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; count: number; match: number; shared: string[] } | null>(null);
  const close = () => useUiStore.getState().setBlend(null);
  const phoneShare = window.MonkeyAndroid?.shareText;
  // Closing the window calls the blend off.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  async function give() {
    const taste = myTaste(usePlayerStore.getState(), name);
    if (!taste.songs.length && !taste.artists.length) {
      setStatus(tr("Play or like a few songs first, so there is a taste to share."));
      return;
    }
    const code = tasteCode({ ...taste, id: myId() });
    setMine(code);
    const message = tr("Blend your music with mine in Monkey Music:") + `
${code}`;
    if (phoneShare) {
      window.MonkeyAndroid!.shareText!(message);
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setStatus(tr("Copied. Send it in a message."));
    } catch {
      setStatus(tr("Copy the code below and send it in a message."));
    }
  }

  async function make() {
    const other = readTasteCode(theirs);
    if (!other) {
      setStatus(tr("That is not a whole Blend code. Copy the full message and paste it again."));
      return;
    }
    void audioEngine.unlock(); // while the click still counts
    const wanted = stillWanted();
    setBusy(true);
    setStatus(tr("Blending..."));
    const state = usePlayerStore.getState();
    const own = myTaste(state, name);
    const shared = sharedArtists(own, other);

    // A few songs neither of you has, from the music you have in common.
    const seeds = shared.length ? shared.slice(0, 2) : [other.artists[0], own.artists[0]].filter(Boolean);
    const found = await Promise.allSettled(seeds.map((a) => fetchRadio(`songs like ${a}`)));
    if (!open.current) return;
    const heard = new Set<string>();
    for (const t of [...knownTracks(state).values(), ...other.songs]) {
      heard.add(t.id);
      heard.add(`${t.title}|${t.artist}`.toLowerCase());
    }
    const fresh = freshPicks(found.map((r): Track[] => (r.status === "fulfilled" ? r.value : [])), heard, 14);

    const tracks = blendMix(own, other, fresh).filter((t) => !isBlocked(t, state));
    setBusy(false);
    if (!tracks.length) {
      setStatus(tr("Nothing could be blended. Check your connection and try again."));
      return;
    }
    const store = usePlayerStore.getState();
    // Blending again with the same person refreshes their playlist.
    const made = madeBefore();
    const target = blendTarget(store.playlists, made, other);
    const title = target.title;
    let id = target.id;
    if (id) store.setPlaylistTracks(id, tracks);
    else id = store.createPlaylistWithTracks(title, tracks);
    const person = blendPerson(other);
    if (person) {
      try {
        window.localStorage.setItem(MADE_KEY, JSON.stringify({ ...made, [person]: id }));
      } catch {}
    }
    const started = wanted() && store.playMix(tracks);
    setStatus("");
    setResult({ id, count: tracks.length, match: tasteMatch(own, other), shared });
    if (started) pushToast(tr("{title} is playing", { title }), "success");
  }

  return (
    <Modal title={tr("Blend with someone")} icon={<Blend size={20} />} onClose={close}>
      <p className="sheet-note">
        {tr("Swap codes with another person who has Monkey Music and get one mix made from both of you. The code holds only the names of your favourite songs and artists.")}
      </p>
      <input
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          try {
            window.localStorage.setItem(NAME_KEY, e.target.value);
          } catch {}
        }}
        aria-label={tr("Your name")}
        placeholder={tr("Your name (they will see it)")}
        maxLength={30}
        className="text-input"
      />
      <button className="btn-glass pill" style={{ alignSelf: "flex-start" }} onClick={() => void give()}>
        {phoneShare ? <Share2 size={15} /> : <Copy size={15} />} {phoneShare ? tr("Send my code") : tr("Copy my code")}
      </button>
      {mine && (
        <textarea
          className="text-input code-box"
          aria-label={tr("Your code")}
          readOnly
          value={mine}
          rows={2}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}

      <textarea
        className="text-input code-box"
        aria-label={tr("Their code")}
        placeholder={tr("Paste their code here")}
        value={theirs}
        maxLength={MAX_CODE}
        rows={3}
        onChange={(e) => {
          setTheirs(e.target.value);
          setResult(null);
          setStatus("");
        }}
      />
      <button className="pill pill-primary" style={{ alignSelf: "flex-start" }} disabled={busy || !theirs.trim()} onClick={() => void make()}>
        {busy ? <Loader2 size={15} className="spin" /> : <Blend size={15} />} {tr("Make our blend")}
      </button>
      {status && <div role="status" className="sheet-status">{said(status)}</div>}
      {result && (
        <div role="status" className="blend-result">
          <strong>{tr("{match}% taste match", { match: result.match })}</strong>
          <span>
            {result.shared.length ? tr("You both play {artists}.", { artists: result.shared.slice(0, 4).join(", ") }) : tr("No artists in common yet.")}
          </span>
          <button
            className="btn-glass pill"
            onClick={() => {
              close();
              useUiStore.getState().openPlaylist(result.id);
            }}
          >
            <ListMusic size={15} /> {tr("Open the playlist ({n} songs)", { n: result.count })}
          </button>
        </div>
      )}
    </Modal>
  );
}
