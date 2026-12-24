import { Trophy } from "lucide-react";
import type { Milestone } from "../milestones";
import { tr, locale } from "../i18n";

export function Milestones({ list }: { list: Milestone[] }) {
  return (
    <section className="glass-panel milestones" aria-label={tr("Milestones")}>
      <h2>
        <Trophy size={16} /> {tr("Milestones")}
      </h2>
      <ul>
        {list.map((item) => (
          <li key={item.id}>
            <div className="milestone-top">
              <span>{item.label}</span>
              <b>{item.value.toLocaleString(locale())}</b>
            </div>
            <div
              className="milestone-bar"
              role="progressbar"
              aria-label={item.label}
              aria-valuemin={0}
              aria-valuemax={item.next ?? item.value}
              aria-valuenow={item.value}
            >
              <span style={{ width: `${item.next ? Math.min(100, (item.value / item.next) * 100) : 100}%` }} />
            </div>
            <small>
              {item.reached ? tr("Passed {value}. ", { value: item.reached.toLocaleString(locale()) }) : ""}
              {item.next ? tr("Next: {value}", { value: item.next.toLocaleString(locale()) }) : tr("All steps done.")}
            </small>
          </li>
        ))}
      </ul>
    </section>
  );
}
