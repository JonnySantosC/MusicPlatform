import { Loader2 } from "lucide-react";
import type { Loaded } from "../useLoad";

/** The spinner or the error, while there is nothing to show yet. */
export function LoadState<T>({ result }: { result: Loaded<T> }) {
  if (result.loading) {
    return (
      <div className="glass-panel notice" style={{ display: "flex", gap: "10px", alignItems: "center" }}>
        <Loader2 size={16} className="spin" /> Loading...
      </div>
    );
  }
  if (!result.error) return null;
  return (
    <div className="glass-panel notice">
      {result.error}{" "}
      <button className="btn-glass pill" onClick={result.retry}>
        Try again
      </button>
    </div>
  );
}
