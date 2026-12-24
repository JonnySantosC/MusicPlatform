// Optional free keys that unlock extras. Everything else works without them.
import { useState } from "react";
import { KeyRound } from "lucide-react";
import { loadKeys, saveKey, type Keys } from "../keys";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

const SERVICES: { id: keyof Keys; name: string; unlocks: string; where: string; url: string }[] = [
  {
    id: "gemini",
    name: tr("Google Gemini key"),
    unlocks: tr("Smarter \"Describe a playlist\". Your request and, if ticked, your top artists are sent to Google."),
    where: tr("Get a free key"),
    url: "https://aistudio.google.com/apikey",
  },
  {
    id: "ticketmaster",
    name: tr("Ticketmaster key"),
    unlocks: tr("Upcoming concerts listed on artist pages."),
    where: tr("Get a free key"),
    url: "https://developer.ticketmaster.com/",
  },
  {
    id: "listenbrainz",
    name: tr("ListenBrainz token"),
    unlocks: tr("Keeps your listening history at ListenBrainz, a free open service."),
    where: tr("Get your token"),
    url: "https://listenbrainz.org/settings/",
  },
];

export function ServiceKeys() {
  const [saved, setSaved] = useState(loadKeys);

  return (
    <section className="glass-panel" style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "14px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
        <KeyRound size={16} /> {tr("Free extras (optional)")}
      </div>
      {SERVICES.map((service) => (
        <form
          key={service.id}
          style={{ display: "flex", flexDirection: "column", gap: "6px" }}
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem(service.id) as HTMLInputElement;
            saveKey(service.id, input.value);
            setSaved(loadKeys());
            pushToast(input.value.trim() ? tr("Key saved on this device") : tr("Key removed"), "success");
            input.value = "";
          }}
        >
          <label htmlFor={service.id} style={{ fontSize: "0.86rem", fontWeight: 600 }}>
            {service.name} {saved[service.id] ? tr("(saved)") : ""}
          </label>
          <div style={{ fontSize: "0.76rem", opacity: 0.7 }}>
            {service.unlocks}{" "}
            <a href={service.url} target="_blank" rel="noreferrer" style={{ color: "#c4b5fd" }}>
              {service.where}
            </a>
          </div>
          <div style={{ display: "flex", gap: "8px" }}>
            <input
              id={service.id}
              name={service.id}
              type="password"
              autoComplete="off"
              placeholder={saved[service.id] ? tr("Paste a new key, or save empty to remove") : tr("Paste your key")}
              className="text-input"
              style={{ flex: 1, minWidth: 0 }}
            />
            <button type="submit" className="btn-glass pill">
              {tr("Save")}
            </button>
          </div>
        </form>
      ))}
      <div style={{ fontSize: "0.72rem", opacity: 0.6 }}>{tr("Keys stay on this device and are left out of backups.")}</div>
    </section>
  );
}
