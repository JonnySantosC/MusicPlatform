import { tr } from "../i18n";
// fetch that gives up: a request that never answers must not leave a button
// disabled or a spinner turning for ever.
export async function fetchWithin(ms: number, input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const outer = init.signal;
  const stop = () => controller.abort(outer?.reason);
  if (outer?.aborted) stop();
  outer?.addEventListener("abort", stop, { once: true });
  const timer = setTimeout(() => controller.abort(new DOMException(tr("Took too long"), "TimeoutError")), ms);
  try {
    const res = await fetch(input, { ...init, signal: controller.signal });
    // The limit covers reading the answer too.
    const body = await res.blob();
    return new Response([204, 205, 304].includes(res.status) ? null : body, { status: res.status, headers: res.headers });
  } catch (err) {
    if (controller.signal.aborted && !outer?.aborted) throw new Error(tr("That took too long. Try again."), { cause: err });
    throw err;
  } finally {
    clearTimeout(timer);
    outer?.removeEventListener("abort", stop);
  }
}
