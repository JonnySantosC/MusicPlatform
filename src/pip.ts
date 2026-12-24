// The floating mini player: a small always-on-top window (Chrome and Edge).
import { useUiStore } from "./store/ui";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

declare global {
  interface Window {
    documentPictureInPicture?: {
      requestWindow(options: { width: number; height: number }): Promise<Window>;
    };
  }
}

export const pipSupported = () => typeof window !== "undefined" && "documentPictureInPicture" in window;

/** Opens the floating player, or closes it when it is already open. */
export async function toggleFloatingPlayer() {
  const open = useUiStore.getState().pipWindow;
  if (open) {
    open.close();
    useUiStore.getState().setPipWindow(null);
    return;
  }
  try {
    const win = await window.documentPictureInPicture!.requestWindow({ width: 360, height: 130 });
    // The new window starts blank. Point it at this app, so cover images load,
    // and copy the style rules across.
    const base = win.document.createElement("base");
    base.href = `${window.location.origin}/`;
    const style = win.document.createElement("style");
    style.textContent = [...document.styleSheets]
      .map((sheet) => {
        try {
          return [...sheet.cssRules].map((rule) => rule.cssText).join("\n");
        } catch {
          return ""; // a stylesheet from another site cannot be read
        }
      })
      .join("\n");
    win.document.head.append(base, style);
    win.document.documentElement.style.cssText = document.documentElement.style.cssText;
    win.document.body.className = "pip-body";
    win.document.title = "Monkey Music";
    win.addEventListener("pagehide", () => useUiStore.getState().setPipWindow(null));
    useUiStore.getState().setPipWindow(win);
  } catch {
    pushToast(tr("Could not open the floating player."), "warn");
  }
}
