import { Loader2 } from "lucide-react";
import type { Loaded } from "../useLoad";
import { tr, said } from "../i18n";

/** The spinner or the error, while there is nothing to show yet. */
export function LoadState<T>({ result }: { result: Loaded<T> }) {
  if (result.loading) {
    return (
      <div className="glass-panel notice" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <Loader2 size={16} className="spin" /> {tr("Loading...")}
      </div>
    );
  }
  if (!result.error) return null;
  return (
    <div className="glass-panel notice">
      {said(result.error)}{" "}
      <button className="btn-glass pill" onClick={result.retry}>
        {tr("Try again")}
      </button>
    </div>
  );
}
