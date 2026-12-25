// Whether Monkey Music is already installed on this device, so it is not offered
// again. A browser can only be asked in some cases, so what was once seen is kept.
const KEY = "monkey-app-installed";

export function rememberInstalled(storage: Pick<Storage, "setItem"> = localStorage) {
  try {
    storage.setItem(KEY, "1");
  } catch {
    // A full or blocked store: the button may come back, nothing else.
  }
}

export function seenInstalled(storage: Pick<Storage, "getItem"> = localStorage): boolean {
  try {
    return storage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

type RelatedApps = Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> };

/**
 * Running as an installed app, or the browser knows one is installed. Says so
 * once it is known, and remembers it.
 */
export async function findInstalled(standalone: boolean, nav: RelatedApps = navigator): Promise<boolean> {
  if (standalone) {
    rememberInstalled();
    return true;
  }
  try {
    const apps = await nav.getInstalledRelatedApps?.();
    if (apps?.length) {
      rememberInstalled();
      return true;
    }
  } catch {
    // Not offered here (another page is shown in a frame, or an old browser).
  }
  return seenInstalled();
}
