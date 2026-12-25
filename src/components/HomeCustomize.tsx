// Which boxes Home shows, and how large they are. In Settings.
import { LayoutDashboard } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { djSupported } from "../dj";
import { HOME_CARDS } from "../homeCards";
import { Choices } from "./Choices";
import { tr } from "../i18n";

const SIZES = [["large", tr("Large")], ["compact", tr("Compact")]] as const;

export function HomeCustomize() {
  const { hidden, compact } = usePlayerStore(useShallow((s) => ({ hidden: s.hiddenCards, compact: s.compactMode })));
  return (
    <section className="glass-panel home-edit" role="group" aria-labelledby="home-edit-title">
      <h2 id="home-edit-title" className="section-title">
        <LayoutDashboard size={17} /> {tr("Customize Home Screen")}
      </h2>
      <Choices
        label={tr("Box size")}
        options={SIZES}
        value={compact ? "compact" : "large"}
        onPick={(size) => {
          if ((size === "compact") !== compact) usePlayerStore.getState().toggleCompactMode();
        }}
      />
      <div className="pill-row" role="group" aria-label={tr("Boxes shown")} style={{ alignItems: "center", fontSize: "0.84rem" }}>
        <span>{tr("Show")}</span>
        {HOME_CARDS.filter(([id]) => id !== "dj" || djSupported()).map(([id, name]) => (
          <button
            key={id}
            type="button"
            className={`btn-glass pill ${hidden.includes(id) ? "" : "btn-glass-active"}`}
            aria-pressed={!hidden.includes(id)}
            onClick={() => usePlayerStore.getState().toggleHomeCard(id)}
          >
            {name}
          </button>
        ))}
      </div>
      <p style={{ opacity: 0.7, fontSize: "0.8rem" }}>{tr("A box appears once there is something to put in it.")}</p>
    </section>
  );
}
