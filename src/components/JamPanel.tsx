import { useLostEscape } from "../useLostEscape";
import { useEffect, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { Copy, Loader2, Users, X } from "lucide-react";
import { useUiStore } from "../store/ui";
import { startJam, stopJam } from "../jam";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

function qrImage(text: string) {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  return code.createDataURL(5, 10);
}

export function JamPanel() {
  const open = useUiStore((s) => s.jamOpen);
  return open ? <Panel /> : null;
}

function Panel() {
  const jam = useUiStore((s) => s.jam);
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const close = () => useUiStore.getState().setJamOpen(false);

  useEffect(() => {
    panel.current?.focus();
  }, []);
  useLostEscape(panel, close);

  async function copy() {
    try {
      await navigator.clipboard.writeText(jam!.url);
      pushToast(tr("Link copied"), "success");
    } catch {
      pushToast(tr("Select the link and copy it by hand."), "warn");
    }
  }

  return (
    <div className="palette-backdrop" onClick={close}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={tr("Jam")}
        tabIndex={-1}
        className="palette jam-panel"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") close();
        }}
      >
        <header>
          <Users size={20} />
          <h2>{tr("Jam")}</h2>
          <button className="btn-glass jam-close" aria-label={tr("Close")} onClick={close}>
            <X size={15} />
          </button>
        </header>

        {jam ? (
          <>
            <p>{tr("Scan with a phone on the same Wi-Fi to add songs to your queue.")}</p>
            <img src={qrImage(jam.url)} alt={tr("QR code for the Jam link")} className="jam-qr" />
            <div className="jam-link">
              <input readOnly value={jam.url} aria-label={tr("Jam link")} className="text-input" onFocus={(e) => e.target.select()} />
              <button className="btn-glass pill" onClick={() => void copy()}>
                <Copy size={14} /> {tr("Copy")}
              </button>
            </div>
            <p className="jam-note">
              {tr("If a phone cannot open it, allow Node.js on private networks when Windows asks.")}
            </p>
            {jam.added.length > 0 && (
              <ul aria-label={tr("Added by guests")}>
                {jam.added.map((song, i) => (
                  <li key={jam.added.length - i}>
                    <span className="ellipsis" style={{ flex: 1 }}>{song.title}</span>
                    <small>{song.name}</small>
                  </li>
                ))}
              </ul>
            )}
            <button className="btn-glass pill" style={{ alignSelf: "center" }} onClick={() => void stopJam()}>
              {tr("End Jam")}
            </button>
          </>
        ) : (
          <>
            <p>
              {tr("Friends on your Wi-Fi open a link on their phone, search, and add songs to what you are playing. They cannot see your library or change anything else.")}
            </p>
            <button
              className="pill pill-primary"
              style={{ alignSelf: "center" }}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await startJam();
                setBusy(false);
              }}
            >
              {busy ? <Loader2 size={15} className="spin" /> : <Users size={15} />} {tr("Start a Jam")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
