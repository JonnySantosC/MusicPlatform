// Keeps one podcast episode on the device, or takes it off again.
import { useSyncExternalStore } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { downloadOffline, isSaving, removeOffline, watchSaving } from "../offline";
import { pushToast } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";
import { tr } from "../i18n";

export function EpisodeDownload({ track }: { track: Track }) {
  const saved = usePlayerStore((s) => Boolean(s.offlineTracks[track.id]));
  const busy = useSyncExternalStore(watchSaving, () => isSaving(track.id));
  const title = track.title;

  async function save() {
    const ok = await downloadOffline(track);
    pushToast(ok ? tr("Downloaded \"{title}\" offline", { title }) : tr("Download failed. Try again."), ok ? "success" : "warn");
  }

  if (saved && !busy) {
    return (
      <ConfirmButton
        onConfirm={async () => {
          if (!(await removeOffline(track.id))) pushToast(tr("Could not remove it."), "warn");
        }}
        confirmLabel={tr("Delete?")}
        className="btn-glass pill"
        aria-label={tr("Delete download of {title}", { title })}
        title={tr("Delete download")}
      >
        <Trash2 size={15} />
      </ConfirmButton>
    );
  }
  return (
    <button
      type="button"
      className="btn-glass pill"
      disabled={busy}
      aria-label={busy ? tr("Downloading...") : tr("Download {title}", { title })}
      title={tr("Download Offline")}
      onClick={() => void save()}
    >
      {busy ? <Loader2 size={15} className="spin" /> : <Download size={15} />}
    </button>
  );
}
