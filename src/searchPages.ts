/** The address of the results after these: a longer list, or the next page. */
export function followingPage(endpoint: string): string {
  const url = new URL(endpoint, "http://monkey.local");
  if (url.pathname.startsWith("/api/archive")) {
    url.searchParams.set("page", String(Number(url.searchParams.get("page") ?? 1) + 1));
  } else {
    url.searchParams.set("limit", String(Number(url.searchParams.get("limit") ?? 20) + 20));
  }
  return url.pathname + url.search;
}
