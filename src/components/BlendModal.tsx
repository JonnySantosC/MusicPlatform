// Make one mix out of two people's taste by swapping a code.
import { useState } from "react";
import { Blend, Copy, ListMusic, Loader2, Share2 } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { knownTracks } from "../store/library";
import { isBlocked } from "../store/blocking";
import { blendMix, MAX_CODE, myTaste, readTasteCode, sharedArtists, tasteCode, tasteMatch } from "../blend";
import { freshPicks } from "../picking";
import { fetchRadio } from "../radio";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { Modal } from "./Modal";

const NAME_KEY = "aura-blend-name";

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
  const phoneShare = window.AuraAndroid?.shareText;

  async function give() {
    const taste = myTaste(usePlayerStore.getState(), name);
    if (!taste.songs.length && !taste.artists.length) {
      setStatus("Play or like a few songs first, so there is a taste to share.");
      return;
    }
    const code = tasteCode(taste);
    setMine(code);
    const message = `Blend your music with mine in Aura:\n${code}`;
    if (phoneShare) {
      window.AuraAndroid!.shareText!(message);
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setStatus("Copied. Send it in a message.");
    } catch {
      setStatus("Copy the code below and send it in a message.");
    }
  }

  async function make() {
    const other = readTasteCode(theirs);
    if (!other) {
      setStatus("That is not a whole Blend code. Copy the full message and paste it again.");
      return;
    }
    void audioEngine.unlock(); // while the click still counts
    setBusy(true);
    setStatus("Blending...");
    const state = usePlayerStore.getState();
    const own = myTaste(state, name);
    const shared = sharedArtists(own, other);

    // A few songs neither of you has, from the music you have in common.
    const seeds = shared.length ? shared.slice(0, 2) : [other.artists[0], own.artists[0]].filter(Boolean);
    const found = await Promise.allSettled(seeds.map((a) => fetchRadio(`songs like ${a}`)));
    const heard = new Set<string>();
    for (const t of [...knownTracks(state).values(), ...other.songs]) {
      heard.add(t.id);
      heard.add(`${t.title}|${t.artist}`.toLowerCase());
    }
    const fresh = freshPicks(found.map((r): Track[] => (r.status === "fulfilled" ? r.value : [])), heard, 14);

    const tracks = blendMix(own, other, fresh).filter((t) => !isBlocked(t, state));
    setBusy(false);
    if (!tracks.length) {
      setStatus("Nothing could be blended. Check your connection and try again.");
      return;
    }
    const title = `Blend with ${other.name}`;
    const store = usePlayerStore.getState();
    // Blending again with the same person refreshes their playlist.
    const existing = store.playlists.find((p) => p.name === title);
    let id = existing?.id;
    if (id) store.setPlaylistTracks(id, tracks);
    else id = store.createPlaylistWithTracks(title, tracks);
    store.playMix(tracks);
    setStatus("");
    setResult({ id, count: tracks.length, match: tasteMatch(own, other), shared });
    pushToast(`${title} is playing`, "success");
  }

  return (
    <Modal title="Blend with someone" icon={<Blend size={20} />} onClose={close}>
      <p className="sheet-note">
        Swap codes with another person who has Aura and get one mix made from both of you. The code holds only the
        names of your favourite songs and artists.
      </p>
      <input
        value={name}
        onChange={(e) => {
          setName(e.target.value);
          try {
            window.localStorage.setItem(NAME_KEY, e.target.value);
          } catch {}
        }}
        aria-label="Your name"
        placeholder="Your name (they will see it)"
        maxLength={30}
        className="text-input"
      />
      <button className="btn-glass pill" style={{ alignSelf: "flex-start" }} onClick={() => void give()}>
        {phoneShare ? <Share2 size={15} /> : <Copy size={15} />} {phoneShare ? "Send my code" : "Copy my code"}
      </button>
      {mine && (
        <textarea
          className="text-input code-box"
          aria-label="Your code"
          readOnly
          value={mine}
          rows={2}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}

      <textarea
        className="text-input code-box"
        aria-label="Their code"
        placeholder="Paste their code here"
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
        {busy ? <Loader2 size={15} className="spin" /> : <Blend size={15} />} Make our blend
      </button>
      {status && <div role="status" className="sheet-status">{status}</div>}
      {result && (
        <div role="status" className="blend-result">
          <strong>{result.match}% taste match</strong>
          <span>
            {result.shared.length ? `You both play ${result.shared.slice(0, 4).join(", ")}.` : "No artists in common yet."}
          </span>
          <button
            className="btn-glass pill"
            onClick={() => {
              close();
              useUiStore.getState().openPlaylist(result.id);
            }}
          >
            <ListMusic size={15} /> Open the playlist ({result.count} songs)
          </button>
        </div>
      )}
    </Modal>
  );
}
