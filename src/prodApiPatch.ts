const isDevVite =
  typeof window !== "undefined" && window.location.port === "5173";

const API_ORIGIN = "http://127.0.0.1:4173";
const API_BASE = isDevVite ? "" : API_ORIGIN;

function rewriteUrl(raw: string): string {
  if (!raw) return raw;
  if (!API_BASE) return raw;

  if (raw.startsWith("/api/")) {
    return `${API_BASE}${raw}`;
  }

  try {
    const u = new URL(raw, window.location.href);
    if (u.pathname.startsWith("/api/")) {
      const host = u.hostname;
      if (
        host === "tauri.localhost" ||
        host === "localhost" ||
        host === "127.0.0.1"
      ) {
        return `${API_BASE}${u.pathname}${u.search}${u.hash}`;
      }
    }
  } catch {
    // ignore non-URL values
  }

  return raw;
}

function isApiUrl(url: string): boolean {
  return url.includes("/api/");
}

if (typeof window !== "undefined") {
  const originalFetch = window.fetch.bind(window);

  window.fetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    let target: RequestInfo | URL = input;

    if (typeof input === "string") {
      target = rewriteUrl(input);
    } else if (input instanceof URL) {
      target = new URL(rewriteUrl(input.toString()));
    } else if (input instanceof Request) {
      const rw = rewriteUrl(input.url);
      if (rw !== input.url) {
        target = new Request(rw, {
          method: input.method,
          headers: input.headers,
          body: input.body as BodyInit | null,
          mode: input.mode,
          credentials: input.credentials,
          cache: input.cache,
          redirect: input.redirect,
          referrer: input.referrer,
          referrerPolicy: input.referrerPolicy,
          integrity: input.integrity,
          keepalive: input.keepalive,
          signal: input.signal,
        });
      }
    }

    const targetUrl =
      typeof target === "string"
        ? target
        : target instanceof URL
        ? target.toString()
        : target.url;

    if (!API_BASE || !isApiUrl(targetUrl)) {
      return originalFetch(target, init);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 16; attempt++) {
      try {
        return await originalFetch(target, init);
      } catch (err) {
        lastError = err;
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    }
    throw lastError;
  };

  const originalXhrOpen = XMLHttpRequest.prototype.open;

  type XhrOpenFn = (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) => void;

  const xhrOpen = originalXhrOpen as unknown as XhrOpenFn;

  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest,
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null
  ) {
    const rw = rewriteUrl(typeof url === "string" ? url : url.toString());
    return xhrOpen.call(
      this,
      method,
      rw,
      async ?? true,
      username ?? null,
      password ?? null
    );
  } as typeof XMLHttpRequest.prototype.open;

  const originalSetAttribute = Element.prototype.setAttribute;

  Element.prototype.setAttribute = function (
    this: Element,
    name: string,
    value: string
  ) {
    if (name.toLowerCase() === "src" && typeof value === "string") {
      const rw = rewriteUrl(value);
      if (rw !== value) {
        if (
          this instanceof HTMLMediaElement ||
          this instanceof HTMLImageElement
        ) {
          try {
            this.crossOrigin = "anonymous";
          } catch {
            // ignore
          }
        }
        return originalSetAttribute.call(this, name, rw);
      }
    }
    return originalSetAttribute.call(this, name, value);
  };

  type SrcElement = HTMLMediaElement | HTMLImageElement | HTMLSourceElement;

  function patchSrcProperty(proto: SrcElement) {
    const desc = Object.getOwnPropertyDescriptor(proto, "src");
    if (!desc || !desc.get || !desc.set) return;

    Object.defineProperty(proto, "src", {
      configurable: true,
      enumerable: desc.enumerable,
      get: function (this: SrcElement) {
        return desc.get!.call(this);
      },
      set: function (this: SrcElement, value: string) {
        const str = String(value);
        const rw = rewriteUrl(str);
        if (rw !== str) {
          if (
            this instanceof HTMLMediaElement ||
            this instanceof HTMLImageElement
          ) {
            try {
              this.crossOrigin = "anonymous";
            } catch {
              // ignore
            }
          }
        }
        desc.set!.call(this, rw);
      },
    });
  }

  patchSrcProperty(HTMLMediaElement.prototype);
  patchSrcProperty(HTMLImageElement.prototype);
  patchSrcProperty(HTMLSourceElement.prototype);

  const OriginalAudio = window.Audio;
  const PatchedAudio = function (src?: string) {
    const rw = src !== undefined ? rewriteUrl(String(src)) : src;
    const audio =
      rw !== undefined ? new OriginalAudio(rw) : new OriginalAudio();
    if (rw !== undefined && isApiUrl(rw)) {
      try {
        audio.crossOrigin = "anonymous";
      } catch {
        // ignore
      }
    }
    return audio;
  } as unknown as typeof Audio;

  PatchedAudio.prototype = OriginalAudio.prototype;
  (window as unknown as { Audio: typeof Audio }).Audio = PatchedAudio;
}

export {};