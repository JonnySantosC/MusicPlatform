// What iPhones and iPads need that other devices do not.

/** iPadOS calls itself a Mac, so a Mac with a touch screen is an iPad. */
export function isIOS(
  agent: string = globalThis.navigator?.userAgent ?? "",
  platform: string = globalThis.navigator?.platform ?? "",
  touches: number = globalThis.navigator?.maxTouchPoints ?? 0
): boolean {
  return /iPad|iPhone|iPod/.test(agent) || (platform === "MacIntel" && touches > 1);
}

export const IOS = isIOS();

/** A phone or tablet: its own side buttons set how loud it is. */
export const HANDHELD = IOS || /Android/i.test(globalThis.navigator?.userAgent ?? "");

/** Opened from the Home Screen, without the browser around it. */
export function onHomeScreen(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(
    (window.navigator as Navigator & { standalone?: boolean }).standalone ||
      window.matchMedia?.("(display-mode: standalone)").matches
  );
}

/**
 * Apple's own audio format for a streamed song: every iPhone plays it, with the
 * screen locked too, which is not true of what YouTube offers first.
 */
export function appleAddress(url: string): string {
  if (!/^\/api\/stream\/[^/]+$/.test(url.split("?")[0])) return url;
  return `${url}${url.includes("?") ? "&" : "?"}format=m4a`;
}
