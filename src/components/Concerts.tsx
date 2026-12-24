// Upcoming shows on an artist page. Free search links always; a list inside
// Monkey Music once you add a free Ticketmaster key in Settings.
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { loadKeys } from "../keys";
import { tr, said } from "../i18n";

interface Event {
  name: string;
  date: string | null;
  venue: string;
  city: string;
  url: string | null;
}

export function Concerts({ artist }: { artist: string }) {
  const [key] = useState(() => loadKeys().ticketmaster);
  const [result, setResult] = useState<{ artist: string; events: Event[]; error?: string } | null>(null);

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    fetch(`/api/concerts?artist=${encodeURIComponent(artist)}`, {
      signal: controller.signal,
      headers: { "x-monkey-ticketmaster": key },
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || tr("Concert listings are unavailable."));
        setResult({ artist, events: data.events });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ artist, events: [], error: err instanceof Error ? err.message : tr("Unavailable.") });
        }
      });
    return () => controller.abort();
  }, [artist, key]);

  const q = encodeURIComponent(artist);
  const links = [
    ["Songkick", `https://www.songkick.com/search?query=${q}`],
    ["Bandsintown", `https://www.bandsintown.com/?search_term=${q}`],
    ["Ticketmaster", `https://www.ticketmaster.com/search?q=${q}`],
  ];
  const current = result?.artist === artist ? result : null;

  return (
    <section>
      <h2 className="section-title">{tr("Concerts")}</h2>
      {current && (
        <div className="glass-panel notice" style={{ marginBottom: "10px" }}>
          {(current.error && said(current.error)) ??
            (current.events.length ? (
              <ul style={{ listStyle: "none", padding: 0 }}>
                {current.events.map((e, i) => (
                  <li key={i}>
                    <strong>{e.date ?? tr("Date to be announced")}</strong> · {[e.venue, e.city].filter(Boolean).join(", ")}
                    {e.url && (
                      <>
                        {" · "}
                        <a href={e.url} target="_blank" rel="noreferrer">
                          {tr("Tickets")}
                        </a>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              tr("No upcoming concerts listed.")
            ))}
        </div>
      )}
      <div className="pill-row">
        {links.map(([name, href]) => (
          <a key={name} className="btn-glass pill" href={href} target="_blank" rel="noreferrer">
            <ExternalLink size={13} /> {tr("Search {name}", { name })}
          </a>
        ))}
      </div>
    </section>
  );
}
