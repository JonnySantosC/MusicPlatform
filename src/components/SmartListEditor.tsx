// The window where a Smart Playlist's rules are picked.
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Plus, Wand2, X } from "lucide-react";
import { Modal } from "./Modal";
import { FIELDS, LIMITS, MOST_RULES, OPS, ORDERS, STARTS, type Field, type SmartList, type SmartOrder, type SmartRule } from "../smartRules";
import { tr, trn } from "../i18n";

const fieldName = (field: Field) =>
  ({
    artist: tr("Artist"),
    title: tr("Title"),
    liked: tr("Liked"),
    downloaded: tr("Downloaded|rule"),
    plays: tr("Plays"),
    played: tr("Last played"),
    length: tr("Length"),
  })[field];

function opName(field: Field, op: string): string {
  if (field === "liked" || field === "downloaded") return op === "is" ? tr("yes|rule") : tr("no|rule");
  if (field === "artist" || field === "title") return op === "has" ? tr("contains") : tr("does not contain");
  const names: Record<string, string> = {
    atLeast: tr("at least"),
    under: tr("fewer than"),
    within: tr("in the last"),
    notWithin: tr("not in the last"),
    never: tr("never"),
    longer: tr("longer than"),
    shorter: tr("shorter than"),
  };
  return names[op];
}

const unitName = (field: Field) => (field === "plays" ? tr("times") : field === "played" ? tr("days") : tr("min|unit"));

const orderName = (order: SmartOrder) =>
  ({
    most: tr("Most played"),
    least: tr("Least played"),
    recent: tr("Recently played"),
    title: tr("Title"),
    artist: tr("Artist"),
    shuffle: tr("A new mix each day"),
  })[order];

export function SmartListEditor({
  initial,
  editing,
  countSongs,
  onSave,
  onClose,
}: {
  initial: SmartList;
  editing: boolean;
  countSongs: (list: SmartList) => number;
  onSave: (list: SmartList) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const found = useMemo(() => countSongs(draft), [countSongs, draft]);
  const change = (patch: Partial<SmartList>) => setDraft((d) => ({ ...d, ...patch }));
  const setRule = (index: number, patch: Partial<SmartRule>) => change({ rules: draft.rules.map((r, i) => (i === index ? { ...r, ...patch } : r)) });

  // Drawn over the whole app: inside the page, a phone's bars would cover it.
  return createPortal(
    <Modal title={editing ? tr("Edit Smart Playlist") : tr("New Smart Playlist")} icon={<Wand2 size={20} />} onClose={onClose}>
      <form
        className="smart-editor"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ ...draft, name: draft.name.trim() || tr("My Smart Playlist") });
        }}
      >
        <label className="smart-field">
          <span>{tr("Name")}</span>
          <input className="text-input" value={draft.name} maxLength={100} placeholder={tr("My Smart Playlist")} onChange={(e) => change({ name: e.target.value })} />
        </label>

        {draft.rules.length > 1 && (
          <label className="smart-field">
            <span>{tr("Songs must fit")}</span>
            <select className="text-input" value={draft.match} onChange={(e) => change({ match: e.target.value as SmartList["match"] })}>
              <option value="all">{tr("All the rules")}</option>
              <option value="any">{tr("Any one rule")}</option>
            </select>
          </label>
        )}

        {draft.rules.map((rule, index) => (
          <div key={index} className="smart-rule">
            <div className="smart-fields">
              <select
                className="text-input"
                aria-label={tr("What to look at")}
                value={rule.field}
                onChange={(e) => {
                  const field = e.target.value as Field;
                  setRule(index, { field, op: OPS[field][0], value: STARTS[field] });
                }}
              >
                {FIELDS.map((f) => (
                  <option key={f} value={f}>
                    {fieldName(f)}
                  </option>
                ))}
              </select>
              <select className="text-input" aria-label={tr("How it must compare")} value={rule.op} onChange={(e) => setRule(index, { op: e.target.value })}>
                {OPS[rule.field].map((op) => (
                  <option key={op} value={op}>
                    {opName(rule.field, op)}
                  </option>
                ))}
              </select>
              {(rule.field === "artist" || rule.field === "title") && (
                <input
                  className="text-input smart-value"
                  aria-label={fieldName(rule.field)}
                  value={rule.value}
                  maxLength={100}
                  onChange={(e) => setRule(index, { value: e.target.value })}
                />
              )}
              {(rule.field === "plays" || rule.field === "length" || (rule.field === "played" && rule.op !== "never")) && (
                <span className="smart-number">
                  <input
                    className="text-input"
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100000}
                    aria-label={`${fieldName(rule.field)} (${unitName(rule.field)})`}
                    value={rule.value}
                    onChange={(e) => setRule(index, { value: e.target.value === "" ? "" : Number(e.target.value) })}
                  />
                  <span>{unitName(rule.field)}</span>
                </span>
              )}
            </div>
            <button type="button" className="btn-glass smart-remove" aria-label={tr("Remove rule")} title={tr("Remove rule")} onClick={() => change({ rules: draft.rules.filter((_, i) => i !== index) })}>
              <X size={14} />
            </button>
          </div>
        ))}

        {draft.rules.length < MOST_RULES && (
          <button type="button" className="btn-glass smart-add" onClick={() => change({ rules: [...draft.rules, { field: "plays", op: "atLeast", value: STARTS.plays }] })}>
            <Plus size={14} /> {tr("Add rule")}
          </button>
        )}

        <div className="smart-row">
          <label className="smart-field">
            <span>{tr("Order")}</span>
            <select className="text-input" value={draft.order} onChange={(e) => change({ order: e.target.value as SmartOrder })}>
              {ORDERS.map((order) => (
                <option key={order} value={order}>
                  {orderName(order)}
                </option>
              ))}
            </select>
          </label>
          <label className="smart-field">
            <span>{tr("At most")}</span>
            <select className="text-input" value={draft.limit} onChange={(e) => change({ limit: Number(e.target.value) })}>
              {LIMITS.map((n) => (
                <option key={n} value={n}>
                  {n ? trn(n, "{n} song", "{n} songs") : tr("No limit")}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="sheet-note" role="status">
          {trn(found, "{n} song fits right now", "{n} songs fit right now")}
        </p>
        <div className="smart-row smart-end">
          <button type="button" className="btn-glass" onClick={onClose}>
            {tr("Cancel")}
          </button>
          <button type="submit" className="smart-save">
            {tr("Save")}
          </button>
        </div>
      </form>
    </Modal>,
    document.body
  );
}
