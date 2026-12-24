// The queue, equalizer and effects drawer, sliding in from the side.
import { AnimatePresence, motion } from "framer-motion";
import { useUiStore } from "../store/ui";
import { QueueEQDrawer } from "./QueueEQDrawer";

/** The drawer's width and the space beside it: far enough to be out of sight. */
const AWAY = 400;

// On its own, so opening or closing it redraws nothing else: redrawing the whole
// app at the same moment made the slide stutter.
export function DrawerHost() {
  const tab = useUiStore((s) => s.drawerTab);
  const { setDrawer } = useUiStore.getState();

  return (
    <AnimatePresence>
      {tab && (
        <motion.div
          className="drawer-overlay"
          // All the way in from the side and all the way back out: stopping
          // short and vanishing looked like a stutter.
          initial={{ x: AWAY }}
          animate={{ x: 0, transition: { duration: 0.3, ease: [0.32, 0.72, 0, 1] } }}
          exit={{ x: AWAY, pointerEvents: "none", transition: { duration: 0.24, ease: [0.4, 0, 0.6, 1] } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawer(null);
          }}
        >
          <QueueEQDrawer tab={tab} onTabChange={setDrawer} onClose={() => setDrawer(null)} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
