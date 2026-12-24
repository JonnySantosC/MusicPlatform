// Using less of a phone's data plan: a smaller version of each song when on
// mobile data, and no automatic downloads there.

export type DataSaver = "off" | "mobile" | "always";

/** True on mobile data, or wherever the system says data costs something. */
export function onMobileData(): boolean {
  if (typeof window === "undefined") return false;
  const phone = window.MonkeyAndroid?.isMetered;
  if (phone) return window.MonkeyAndroid!.isMetered!();
  const link = (navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }).connection;
  return Boolean(link?.saveData || link?.type === "cellular");
}

/** A song's address, asking for the small version when data is to be saved. */
export function lighter(url: string, setting: DataSaver, mobile: boolean = onMobileData()): string {
  const save = setting === "always" || (setting === "mobile" && mobile);
  // "?as=" marks a song's own audio playing for its video.
  return save && /^\/api\/stream\/[^?]+(\?as=[\w-]+)?$/.test(url) ? `${url}${url.includes("?") ? "&" : "?"}quality=low` : url;
}
