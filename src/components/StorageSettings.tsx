// Settings: free space, or begin again.
import { useEffect, useState } from "react";
import { Database, Eraser, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { clearTemporaryFiles, deleteAllAndSay, myDownloads, resetRecommendations, startOver, type Downloads } from "../storageActions";
import { ConfirmButton } from "./ConfirmButton";
import { pushToast } from "../utils/toast";
import { formatSize } from "../utils/size";
import { tr, trn } from "../i18n";
import { keepsPhoneCopies, usePhone } from "../phoneStore";

export function StorageSettings() {
  const count = usePlayerStore((s) => Object.keys(s.offlineTracks).length);
  const [downloads, setDownloads] = useState<Downloads | null>(null);
  const [busy, setBusy] = useState<"downloads" | "cache" | "reset" | "erase" | null>(null);
  const phone = usePhone();
  const phoneBytes = [...phone.songs.values()].reduce((sum, bytes) => sum + bytes, 0);

  useEffect(() => {
    let alive = true;
    void myDownloads().then((found) => alive && setDownloads(found));
    return () => {
      alive = false;
    };
  }, [count, busy]);

  const run = (what: NonNullable<typeof busy>, work: () => Promise<void>) => async () => {
    setBusy(what);
    try {
      await work();
    } catch {
      pushToast(tr("That did not work. Check that Monkey Music is running and try again."), "warn");
    } finally {
      setBusy(null);
    }
  };

  const clearCache = run("cache", async () => {
    const { bytes } = await clearTemporaryFiles();
    pushToast(
      bytes === null
        ? tr("Cleared this device's files. The computer's temporary songs can only be cleared on the computer.")
        : tr("Temporary files cleared ({size} freed).", { size: formatSize(bytes) }),
      "success"
    );
  });

  const icon = (what: typeof busy, idle: React.ReactNode) => (busy === what ? <Loader2 size={15} className="spin" /> : idle);

  return (
    <section className="glass-panel storage-settings" aria-label={tr("Storage and reset")}>
      <div className="storage-title">
        <Database size={18} /> {tr("Storage and reset")}
      </div>

      <div className="storage-row">
        <div>
          <strong>{tr("Downloads")}</strong>
          <p>
            {downloads
              ? trn(downloads.ids.length, "{n} download, {size}", "{n} downloads, {size}", { size: formatSize(downloads.bytes) })
              : tr("Looking...")}
          </p>
          {keepsPhoneCopies() && (
            <p>{trn(phone.songs.size, "{n} song on this device, {size}", "{n} songs on this device, {size}", { size: formatSize(phoneBytes) })}</p>
          )}
        </div>
        <ConfirmButton
          onConfirm={run("downloads", deleteAllAndSay)}
          confirmLabel={tr("Delete them all?")}
          className="btn-glass storage-button"
          disabled={busy !== null || !downloads?.ids.length}
        >
          {icon("downloads", <Trash2 size={15} />)} {tr("Delete all downloads")}
        </ConfirmButton>
      </div>

      <div className="storage-row">
        <div>
          <strong>{tr("Temporary files")}</strong>
          <p>{tr("Copies made while streaming. Nothing of yours is lost.")}</p>
        </div>
        <button type="button" className="btn-glass storage-button" disabled={busy !== null} onClick={() => void clearCache()}>
          {icon("cache", <Eraser size={15} />)} {tr("Clear cache")}
        </button>
      </div>

      <div className="storage-row">
        <div>
          <strong>{tr("Home and recommendations")}</strong>
          <p>{tr("Forgets what you played and searched, and empties the queue. Likes, playlists and downloads stay.")}</p>
        </div>
        <ConfirmButton
          onConfirm={run("reset", resetRecommendations)}
          confirmLabel={tr("Reset them?")}
          className="btn-glass storage-button"
          disabled={busy !== null}
        >
          {icon("reset", <RotateCcw size={15} />)} {tr("Reset recommendations")}
        </ConfirmButton>
      </div>

      <div className="storage-row">
        <div>
          <strong>{tr("Start over")}</strong>
          <p>{tr("Erases your music, playlists, likes, history and downloads. To keep a copy, first use Export Backup in Library.")}</p>
        </div>
        <ConfirmButton
          onConfirm={run("erase", startOver)}
          confirmLabel={tr("Erase it all for good?")}
          className="btn-glass storage-button storage-danger"
          disabled={busy !== null}
        >
          {icon("erase", <Trash2 size={15} />)} {tr("Erase everything")}
        </ConfirmButton>
      </div>
    </section>
  );
}
