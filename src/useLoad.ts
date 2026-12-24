// Loads JSON from Monkey Music's server, with loading and error states.
import { useEffect, useState } from "react";
import { fetchWithin } from "./utils/apiFetch";
import { tr } from "./i18n";

export interface Loaded<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  retry: () => void;
}

export function useLoad<T>(url: string | null): Loaded<T> {
  const [state, setState] = useState<{ url: string; data: T | null; error: string | null } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    // Gives up rather than showing "Loading" for ever.
    fetchWithin(60_000, url, { signal: controller.signal })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!res.ok || !data) throw new Error(data?.error || tr("That is unavailable right now."));
        setState({ url, data, error: null });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({ url, data: null, error: err instanceof Error ? err.message : tr("Unavailable.") });
      });
    return () => controller.abort();
  }, [url, attempt]);

  // An answer for a previous address is ignored while the new one loads.
  const current = url && state?.url === url ? state : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? null,
    loading: Boolean(url) && !current,
    retry: () => {
      setState(null);
      setAttempt((n) => n + 1);
    },
  };
}
