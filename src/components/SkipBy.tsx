// Back 15 seconds and forward 30, as podcast and audiobook players have them.
import { RotateCcw, RotateCw } from "lucide-react";
import type { CSSProperties } from "react";
import { audioEngine } from "../audio/audioEngine";
import { tr } from "../i18n";

export function SkipBy({ seconds, size, style }: { seconds: -15 | 30; size: number; style?: CSSProperties }) {
  const Arrow = seconds < 0 ? RotateCcw : RotateCw;
  const label = seconds < 0 ? tr("Back {n} seconds", { n: -seconds }) : tr("Forward {n} seconds", { n: seconds });
  return (
    <button className="btn-glass skip-by" style={style} aria-label={label} title={label} onClick={() => audioEngine.skip(seconds)}>
      <Arrow size={size + 8} strokeWidth={1.75} />
      <span aria-hidden="true">{Math.abs(seconds)}</span>
    </button>
  );
}
