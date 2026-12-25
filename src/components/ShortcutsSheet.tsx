// The list of keyboard shortcuts.
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { tr } from "../i18n";

export function ShortcutsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const glass = usePlayerStore((s) => s.iosLiquidGlass !== false);
  const keys = [
    [tr("Space"), tr("Play / Pause")],
    ["← / →", tr("Seek -5s / +5s")],
    ["0 – 9", tr("Jump to that part of the song")],
    ["Shift + ← / →", tr("Previous / Next Track")],
    ["↑ / ↓", tr("Volume Up / Down")],
    ["M", tr("Mute / Unmute")],
    ["L", tr("Like the Current Song")],
    ["F", tr("Fullscreen Now Playing")],
    ["V", tr("Visuals Only, in full screen")],
    ["Esc", tr("Close a window, then leave full screen")],
    ["Q", tr("Toggle Queue Drawer")],
    ["E", tr("Toggle Equalizer")],
    ["X", tr("Toggle Shuffle")],
    ["Y", tr("Show or hide the lyrics")],
    ["B", tr("Bookmark this moment")],
    ["R", tr("Cycle Repeat (Off / All / One)")],
    ["S", tr("Your Sound Stats")],
    ["Ctrl / ⌘ + K", tr("Quick Search")],
    ["Ctrl / ⌘ + B", tr("Collapse or expand the sidebar")],
    ["?", tr("Toggle Shortcuts Cheat Sheet")],
  ];
  return (
    <AnimatePresence>
      {open && (
        // Only the shade fades here: fading the whole layer would switch the
        // card's frosted glass off until the end.
        <motion.div
          initial={{ backgroundColor: "rgba(0,0,0,0)" }}
          animate={{ backgroundColor: "rgba(0,0,0,0.62)" }}
          exit={{ backgroundColor: "rgba(0,0,0,0)" }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label={tr("Keyboard shortcuts")}
          className="shortcuts-shade"
        >
          <motion.div
            onClick={(e) => e.stopPropagation()}
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            className={`shortcuts-card ${glass ? "liquid-glass-ios" : "glass-panel"}`}
          >
            <div className="shortcuts-head">
              <div className="shortcuts-title">{tr("Keyboard Shortcuts")}</div>
              <button onClick={onClose} className="btn-glass shortcuts-close" aria-label={tr("Close shortcuts")}>
                <X size={15} />
              </button>
            </div>
            {keys.map(([key, what]) => (
              <div key={key} className="shortcuts-row">
                <code>{key}</code>
                <span>{what}</span>
              </div>
            ))}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
