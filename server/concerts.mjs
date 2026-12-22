// Upcoming concerts from Ticketmaster, using the listener's own free key.

export async function findConcerts(artist, key, fetchImpl = (...args) => fetch(...args)) {
  const url =
    "https://app.ticketmaster.com/discovery/v2/events.json" +
    `?apikey=${encodeURIComponent(key)}&keyword=${encodeURIComponent(artist)}` +
    "&classificationName=music&size=10&sort=date,asc";
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(10000) });
  if (res.status === 401) throw new Error("bad key");
  if (!res.ok) throw new Error(`ticketmaster ${res.status}`);
  const data = await res.json();
  return (data?._embedded?.events ?? []).map((e) => {
    const venue = e._embedded?.venues?.[0];
    return {
      name: e.name,
      date: e.dates?.start?.localDate ?? null,
      venue: venue?.name ?? "",
      city: [venue?.city?.name, venue?.country?.countryCode].filter(Boolean).join(", "),
      url: typeof e.url === "string" && e.url.startsWith("https://") ? e.url : null,
    };
  });
}
