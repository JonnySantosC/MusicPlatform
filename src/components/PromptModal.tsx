// "Describe a playlist": the free take on Spotify's prompted playlists.
import { useEffect, useRef, useState } from "react";
import { Loader2, Play, Save, Sparkles } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { generatePlaylist, type Engine } from "../ai/generate";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { Modal } from "./Modal";
import { TrackRow } from "./TrackRow";

const EXAMPLES = ["chill 90s hip hop for studying", "happy latin road trip", "songs like Daft Punk", "rainy day jazz, no vocals"];

export function PromptModal() {
  const open = useUiStore((s) => s.promptOpen);
  return open ? <Sheet /> : null;
}

function Sheet() {
  const [prompt, setPrompt] = useState("");
  const [useTaste, setUseTaste] = useState(true);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tracks: Track[]; engine: Engine; prompt: string } | null>(null);
  const close = () => useUiStore.getState().setPromptOpen(false);
  const work = useRef<AbortController | null>(null);
  useEffect(() => () => work.current?.abort(), []);

  async function generate(text: string) {
    const wanted = text.trim();
    if (!wanted || busy) return;
    setBusy(true);
    setResult(null);
    try {
      work.current = new AbortController();
      const { tracks, engine } = await generatePlaylist(wanted, { useTaste, onProgress: setStatus, signal: work.current.signal });
      if (!tracks.length) throw new Error("Nothing matched. Try other words.");
      setResult({ tracks, engine, prompt: wanted });
      setStatus("");
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not make that playlist.");
    } finally {
      setBusy(false);
    }
  }

  const play = (start = 0) => {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(result!.tracks, start);
  };

  return (
    <Modal title="Describe a playlist" icon={<Sparkles size={20} />} onClose={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void generate(prompt);
        }}
        style={{ display: "flex", gap: "8px" }}
      >
        <input
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          aria-label="What do you want to hear?"
          placeholder="What do you want to hear?"
          maxLength={300}
          className="text-input"
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="submit" className="pill pill-primary" disabled={busy || !prompt.trim()}>
          {busy ? <Loader2 size={15} className="spin" /> : <Sparkles size={15} />} Make
        </button>
      </form>
      <label className="check-row">
        <input type="checkbox" checked={useTaste} onChange={(e) => setUseTaste(e.target.checked)} />
        Take my favourite artists into account
      </label>

      {!result && !busy && (
        <div className="pill-row" style={{ justifyContent: "center" }}>
          {EXAMPLES.map((example) => (
            <button
              key={example}
              className="btn-glass pill"
              onClick={() => {
                setPrompt(example);
                void generate(example);
              }}
            >
              {example}
            </button>
          ))}
        </div>
      )}
      {status && <div role="status" className="sheet-status">{status}</div>}

      {result && (
        <>
          <div className="pill-row" style={{ justifyContent: "center" }}>
            <button className="pill pill-primary" onClick={() => play()}>
              <Play size={15} fill="#0a0a0f" /> Play
            </button>
            <button
              className="btn-glass pill"
              onClick={() => {
                usePlayerStore.getState().createPlaylistWithTracks(result.prompt.slice(0, 60), result.tracks);
                pushToast("Saved to your playlists", "success");
              }}
            >
              <Save size={15} /> Save
            </button>
          </div>
          <div className="sheet-note">
            {result.tracks.length} songs · made with {result.engine}
          </div>
          <div className="sheet-list">
            {result.tracks.map((track, i) => (
              <TrackRow key={track.id} track={track} onPlay={() => play(i)} />
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
