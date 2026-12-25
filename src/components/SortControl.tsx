import { ArrowDownUp } from "lucide-react";
import { tr } from "../i18n";

/** A choice of order, and a button that turns the list round. */
export function SortControl<T extends string>({
  label,
  options,
  sort,
}: {
  /** What is being sorted, for screen readers. */
  label: string;
  /** Each choice and its name, in the order offered. */
  options: readonly (readonly [T, string])[];
  sort: { by: T; reverse: boolean; setBy: (by: T) => void; flip: () => void };
}) {
  return (
    <span className="sort-control">
      <select className="text-input" value={sort.by} onChange={(e) => sort.setBy(e.target.value as T)} aria-label={label}>
        {options.map(([value, name]) => (
          <option key={value} value={value}>
            {name}
          </option>
        ))}
      </select>
      <button
        type="button"
        className={`btn-glass sort-flip ${sort.reverse ? "btn-glass-active" : ""}`}
        aria-pressed={sort.reverse}
        aria-label={tr("Reverse order")}
        title={tr("Reverse order")}
        onClick={sort.flip}
      >
        <ArrowDownUp size={15} />
      </button>
    </span>
  );
}
