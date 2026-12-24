// "Your Sound": the overview, the listening history and the recap.
import { useUiStore, type SoundTab } from "../store/ui";
import { StatsView } from "./StatsView";
import { HistoryView } from "./HistoryView";
import { RecapView } from "./RecapView";
import { tr } from "../i18n";

const TABS: [SoundTab, string][] = [
  ["overview", tr("Overview")],
  ["history", tr("History")],
  ["recap", tr("Recap")],
];

export function SoundView() {
  const tab = useUiStore((s) => s.soundTab);
  return (
    <div style={{ maxWidth: "980px", display: "flex", flexDirection: "column", gap: "18px" }}>
      <div className="pill-row" role="tablist" aria-label={tr("Your Sound")}>
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={`btn-glass pill ${tab === id ? "btn-glass-active" : ""}`}
            onClick={() => useUiStore.getState().openSound(id)}
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {tab === "history" ? <HistoryView /> : tab === "recap" ? <RecapView /> : <StatsView />}
      </div>
    </div>
  );
}
