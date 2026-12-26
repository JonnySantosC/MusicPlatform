// Prompted playlists. Uses Gemini (with your free key) or Chrome's on-device
// model to suggest songs when available, and plain searches otherwise.
import { fetchWithin } from "../utils/apiFetch";
import { usePlayerStore, type Track } from "../store/player";
import { topArtists } from "../store/library";
import { isBlocked } from "../store/blocking";
import { uniqueById } from "../store/sanitize";
import { loadKeys } from "../keys";
import { parsePrompt } from "./prompt";
import { tr } from "../i18n";

export type Engine = "Gemini" | "Chrome on-device AI" | "Built-in";

interface LanguageModelSession {
  prompt(text: string, options?: object): Promise<string>;
  destroy?(): void;
}
declare global {
  interface Window {
    LanguageModel?: {
      availability(options?: object): Promise<string>;
      create(options?: object): Promise<LanguageModelSession>;
    };
  }
}

interface Suggestion {
  title: string;
  artist: string;
}

const SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: { title: { type: "string" }, artist: { type: "string" } },
    required: ["title", "artist"],
  },
};

const question = (prompt: string, artists: string[], count: number) =>
  `Suggest ${count} real, released songs for this request: "${prompt}".` +
  (artists.length ? ` The listener often plays: ${artists.join(", ")}.` : "") +
  ' Reply with only a JSON array of {"title", "artist"} objects.';

export function readSuggestions(reply: string): Suggestion[] {
  const json = reply.slice(reply.indexOf("["), reply.lastIndexOf("]") + 1);
  const list: unknown = JSON.parse(json);
  if (!Array.isArray(list)) return [];
  return list
    .filter((s): s is Suggestion => typeof s?.title === "string" && typeof s?.artist === "string")
    .slice(0, 50);
}

const GOOGLE = "https://generativelanguage.googleapis.com/v1beta";

/** Picks a current free "Flash" model, so renames do not break the feature. */
export function pickGeminiModel(models: { name: string; supportedGenerationMethods?: string[] }[]) {
  const usable = models
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""));
  return (
    usable.find((n) => n === "gemini-flash-latest") ??
    usable
      .filter((n) => /^gemini-[\d.]+-flash(-lite)?$/.test(n))
      .sort((a, b) => newer(b, a) || a.length - b.length)[0]
  );
}

/** Compares versions number by number: 2.10 comes after 2.5. */
function newer(a: string, b: string): number {
  const [x, y] = [a, b].map((name) => name.split("-")[1].split(".").map(Number));
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const gap = (x[i] || 0) - (y[i] || 0);
    if (gap) return gap;
  }
  return 0;
}

async function fromGemini(key: string, text: string, signal?: AbortSignal): Promise<Suggestion[]> {
  const headers = { "x-goog-api-key": key, "Content-Type": "application/json" };
  const list = await fetchWithin(20_000, `${GOOGLE}/models?pageSize=200`, { headers, signal });
  if (!list.ok) throw new Error(tr("Gemini did not accept that key."));
  const model = pickGeminiModel((await list.json()).models ?? []);
  if (!model) throw new Error(tr("No free Gemini model is available for that key."));
  const res = await fetchWithin(60_000, `${GOOGLE}/models/${model}:generateContent`, {
    signal,
    method: "POST",
    headers,
    body: JSON.stringify({
      contents: [{ parts: [{ text }] }],
      generationConfig: { responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(res.status === 429 ? tr("Gemini's free limit is used up for now.") : tr("Gemini failed."));
  const data = await res.json();
  return readSuggestions(data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]");
}

const ON_DEVICE = {
  expectedInputs: [{ type: "text", languages: ["en"] }],
  expectedOutputs: [{ type: "text", languages: ["en"] }],
};

async function onDeviceReady() {
  try {
    return Boolean(window.LanguageModel) && (await window.LanguageModel!.availability(ON_DEVICE)) !== "unavailable";
  } catch {
    return false;
  }
}

async function fromDevice(text: string): Promise<Suggestion[]> {
  const session = await window.LanguageModel!.create(ON_DEVICE);
  try {
    return readSuggestions(await session.prompt(text, { responseConstraint: SCHEMA }));
  } finally {
    session.destroy?.();
  }
}

async function search(query: string, signal?: AbortSignal): Promise<Track[]> {
  const res = await fetchWithin(60_000, `/api/search?q=${encodeURIComponent(query)}`, { signal });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.results)) throw new Error(data?.error || tr("Search failed."));
  // Single songs only: searches also return hour-long mixes.
  return (data.results as Track[]).filter((t) => !t.duration || (t.duration >= 60 && t.duration <= 720));
}

/** Runs searches a few at a time so the server is not swamped. */
async function searchAll(queries: string[], onStep: (done: number) => void, signal?: AbortSignal) {
  // Every slot starts empty: a search never started (cancelled) must not leave a hole.
  const results: Track[][] = queries.map(() => []);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < queries.length && !signal?.aborted) {
      const i = next++;
      results[i] = await search(queries[i], signal).catch(() => []);
      onStep(++done);
    }
  };
  await Promise.all([worker(), worker()]);
  return results;
}

export async function generatePlaylist(
  prompt: string,
  { useTaste, onProgress, signal }: { useTaste: boolean; onProgress: (text: string) => void; signal?: AbortSignal }
): Promise<{ tracks: Track[]; engine: Engine }> {
  const state = usePlayerStore.getState();
  const artists = useTaste ? topArtists(state, 5) : [];
  const parsed = parsePrompt(prompt, artists);

  let suggestions: Suggestion[] = [];
  let engine: Engine = "Built-in";
  const { gemini } = loadKeys();
  try {
    if (gemini) {
      onProgress(tr("Asking Gemini..."));
      suggestions = await fromGemini(gemini, question(prompt, artists, parsed.count), signal);
      engine = "Gemini";
    } else if (await onDeviceReady()) {
      onProgress(tr("Thinking on this computer..."));
      suggestions = await fromDevice(question(prompt, artists, parsed.count));
      engine = "Chrome on-device AI";
    }
  } catch (err) {
    onProgress(err instanceof Error ? err.message : tr("The AI did not answer."));
  }

  let found: Track[];
  if (suggestions.length) {
    const results = await searchAll(
      suggestions.slice(0, parsed.count).map((s) => `${s.artist} ${s.title}`),
      (done) => onProgress(tr("Finding songs {done}/{total}...", { done, total: Math.min(suggestions.length, parsed.count) })),
      signal
    );
    found = results.flatMap((list) => list.slice(0, 1));
  } else {
    engine = "Built-in";
    if (!parsed.queries.length) throw new Error(tr("Try describing a mood, genre, decade or artist."));
    const results = await searchAll(parsed.queries, (done) => onProgress(tr("Searching {done}/{total}...", { done, total: parsed.queries.length })), signal);
    // Take turns between the searches so no single one dominates.
    found = [];
    for (let i = 0; i < 12; i++) for (const list of results) if (list[i]) found.push(list[i]);
  }

  const allowed = uniqueById(found).filter(
    (t) => !isBlocked(t, state) && !parsed.exclude.some((x) => `${t.title} ${t.artist}`.toLowerCase().includes(x))
  );
  return { tracks: allowed.slice(0, parsed.count), engine };
}
