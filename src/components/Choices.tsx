/** A labelled row of buttons where one is picked. */
export function Choices<T extends string>({
  label,
  options,
  value,
  onPick,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onPick: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="pill-row" style={{ alignItems: "center", fontSize: "0.84rem" }}>
      <span>{label}</span>
      {options.map(([id, name]) => (
        <button key={id} type="button" className={`btn-glass pill ${value === id ? "btn-glass-active" : ""}`} aria-pressed={value === id} onClick={() => onPick(id)}>
          {name}
        </button>
      ))}
    </div>
  );
}
