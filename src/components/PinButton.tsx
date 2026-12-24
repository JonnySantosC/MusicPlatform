import { Pin as PinIcon, PinOff } from "lucide-react";
import { usePlayerStore, type Pin } from "../store/player";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

export function PinButton({ pin }: { pin: Pin }) {
  const pinned = usePlayerStore((s) => s.pins.some((p) => p.type === pin.type && p.id === pin.id));
  return (
    <button
      className={`btn-glass pill ${pinned ? "btn-glass-active" : ""}`}
      aria-pressed={pinned}
      onClick={() => {
        if (!usePlayerStore.getState().togglePin(pin)) {
          pushToast(tr("Unpin something first. Twelve is the most."), "warn");
        }
      }}
    >
      {pinned ? <PinOff size={15} /> : <PinIcon size={15} />}
      {pinned ? tr("Unpin") : tr("Pin")}
    </button>
  );
}
