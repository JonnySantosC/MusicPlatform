// Which language the app speaks, for this user. Its heading is in both, so it
// can be found by someone who landed in the other one.
import { Languages } from "lucide-react";
import { languageChoice, setLanguageChoice, tr, type LanguageChoice } from "../i18n";

const CHOICES: [LanguageChoice, string][] = [
  ["auto", tr("Automatic")],
  ["en", "English"],
  ["es", "Español"],
];

export function LanguagePicker() {
  const chosen = languageChoice();
  return (
    <section
      className="glass-panel language-picker"
      aria-label={tr("Language")}
      style={{ padding: "18px", borderRadius: "18px", display: "flex", flexDirection: "column", gap: "12px" }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "8px", fontWeight: 700 }}>
        <Languages size={18} /> <span lang="en">Language</span> · <span lang="es">Idioma</span>
      </div>
      <div className="pill-row" role="group" aria-label={tr("Language")}>
        {CHOICES.map(([value, label]) => (
          <button
            key={value}
            className={`btn-glass pill ${chosen === value ? "btn-glass-active" : ""}`}
            aria-pressed={chosen === value}
            onClick={() => value !== chosen && setLanguageChoice(value)}
          >
            {label}
          </button>
        ))}
      </div>
      <p style={{ fontSize: "0.76rem", opacity: 0.72, margin: 0 }}>
        {tr("Automatic follows your device's language. Changing it reloads the app.")}
      </p>
    </section>
  );
}
