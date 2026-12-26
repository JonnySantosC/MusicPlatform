import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { Download, RefreshCw, WifiOff, ServerOff } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { isAndroidApp } from "../android";
import { findInstalled, rememberInstalled } from "../installed";
import { onHomeScreen } from "../platform";
import { dismissToast, pushToast } from "../utils/toast";
import { tr } from "../i18n";
import { setComputerAway, useComputerAway } from "../computerAway";
import { keepsPhoneCopies, syncPhone } from "../phoneStore";
import { finishPendingDownloads } from "../offline";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** In `npm run dev`, a service worker only gets in the way: remove it. */
async function removeServiceWorkers() {
  const regs = await navigator.serviceWorker.getRegistrations();
  if (!regs.length) return;
  await Promise.all(regs.map((r) => r.unregister()));
  const keys = await caches.keys();
  await Promise.all(keys.map((k) => caches.delete(k)));
  if (navigator.serviceWorker.controller) window.location.reload();
}

export function PwaManager({ slot }: { slot: HTMLElement | null }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);
  const [serverDown, setServerDown] = useState(false);
  // The computer answers, but will not let this device in.
  const [refused, setRefused] = useState<{ code: string } | null>(null);
  // Said at once on a device with its own songs: what plays has just changed.
  const away = useComputerAway();
  // Unknown until both have answered: the button must not flash up and vanish.
  const [hereAlready, setHereAlready] = useState<boolean | null>(null);
  const [onComputer, setOnComputer] = useState<boolean | null>(null);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      rememberInstalled();
      setHereAlready(true);
      setDeferredPrompt(null);
      pushToast(tr("Monkey Music installed!"), "success");
    };
    let toldOffline = 0;
    const onOnline = () => {
      setOffline(false);
      // No longer true: two messages would also reach down over the controls.
      dismissToast(toldOffline);
      pushToast(tr("Back online"), "success");
    };
    const onOffline = () => {
      setOffline(true);
      toldOffline = pushToast(tr("Offline mode — downloaded music still works"), "warn");
    };

    void findInstalled(onHomeScreen()).then(setHereAlready);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  // Service worker: register once, and move to a new build as soon as we can.
  useEffect(() => {
    // The Android app carries its own copy of everything, updated with the APK.
    if (!("serviceWorker" in navigator) || isAndroidApp()) return;
    if (import.meta.env.DEV) {
      removeServiceWorkers().catch(() => {});
      return;
    }

    // False only on the very first visit, until the first worker takes over.
    let controlled = Boolean(navigator.serviceWorker.controller);
    let asked = false;
    let reloaded = false;
    let registration: ServiceWorkerRegistration | null = null;
    const gone = new AbortController();

    const reload = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    const onControllerChange = () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      // The other window (browser or app) may have applied the update, so
      // check here too that no music gets cut off.
      if (!asked && busy()) setApplyUpdate(() => reload);
      else reload();
    };

    // A reload would interrupt music, or a Jam that guests are using.
    const busy = () => usePlayerStore.getState().isPlaying || useUiStore.getState().jam !== null;

    // Nothing playing: update silently. Music playing: ask first.
    const offer = (worker: ServiceWorker) => {
      if (!navigator.serviceWorker.controller) return;
      const activate = () => worker.postMessage({ type: "SKIP_WAITING" });
      if (!busy()) return activate();
      setApplyUpdate(() => () => {
        asked = true;
        activate();
      });
    };

    const watch = (reg: ServiceWorkerRegistration) => {
      if (gone.signal.aborted) return;
      registration = reg;
      if (reg.waiting) offer(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed") offer(installing);
        }, { signal: gone.signal });
      }, { signal: gone.signal });
    };

    const checkForUpdate = () => {
      if (document.visibilityState === "visible") {
        registration?.update().catch(() => {});
      }
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    navigator.serviceWorker
      .register("/sw.js", { updateViaCache: "none" })
      .then(watch)
      .catch(() => {});

    const timer = window.setInterval(checkForUpdate, 60_000);
    document.addEventListener("visibilitychange", checkForUpdate);

    return () => {
      gone.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", checkForUpdate);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
    };
  }, []);

  // Tell the user plainly when the local server is not running.
  useEffect(() => {
    let failures = 0;
    let stopped = false;
    let gone = false;
    // A device with its own copies of songs plays those while this is so.
    const reached = (yes: boolean) => {
      if (!keepsPhoneCopies() || stopped) return;
      setComputerAway(!yes);
      if (yes && gone) void finishPendingDownloads().then(syncPhone);
      gone = !yes;
    };

    const ping = async () => {
      let answered = false;
      try {
        const res = await fetch("/api/health", { signal: AbortSignal.timeout(4000) });
        answered = true;
        if (!stopped) setRefused(res.status === 403 ? { code: res.headers.get("x-monkey-code") ?? "" } : null);
        if (!res.ok) throw new Error("unhealthy");
        failures = 0;
        reached(true);
        const body = await res.json().catch(() => null);
        if (!stopped) setOnComputer(body?.installed === true);
      } catch {
        // Not reached at all: what the computer said last time no longer holds.
        if (!answered && !stopped) setRefused(null);
        failures += 1;
        reached(false);
      }
      if (!stopped) setServerDown(failures >= 2);
    };

    void ping();
    const early = window.setTimeout(ping, 3000);
    const timer = window.setInterval(ping, 15_000);
    window.addEventListener("focus", ping);
    // A phone does not always say "focus" when the app is opened again.
    const shown = () => document.visibilityState === "visible" && void ping();
    document.addEventListener("visibilitychange", shown);
    return () => {
      document.removeEventListener("visibilitychange", shown);
      stopped = true;
      window.clearTimeout(early);
      window.clearInterval(timer);
      window.removeEventListener("focus", ping);
    };
  }, []);

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setDeferredPrompt(null);
    }
  }

  const offerInstall = deferredPrompt !== null && hereAlready === false && onComputer === false;
  if (!slot || (!offerInstall && !applyUpdate && !offline && !serverDown && !away)) return null;

  // In the page itself, above its title: floating, these covered the buttons
  // in the top corner.
  return createPortal(
    <div className="status-pills">
      {applyUpdate && (
        <button
          onClick={applyUpdate}
          className="btn-glass btn-glass-active"
          style={pill}
        >
          <RefreshCw size={14} /> {tr("New version ready — Reload")}
        </button>
      )}

      {offerInstall && (
        <button onClick={handleInstall} className="btn-glass btn-glass-active" style={pill}>
          <Download size={14} /> {tr("Install Monkey Music App")}
        </button>
      )}

      {(serverDown || away) && (
        <div className="liquid-glass-ios" role="status" style={{ ...pill, color: "#ff9aab" }}>
          <ServerOff size={14} />{" "}
          {keepsPhoneCopies()
            ? refused
              ? refused.code
                ? tr("Approve this device on the computer, code {code} — your downloads still play", { code: refused.code })
                : tr("The computer has not let this device in — your downloads still play")
              : tr("Computer not reachable — your downloads still play")
            : tr("Monkey Music server is not running — run “npm run app”")}
        </div>
      )}

      {offline && (
        <div className="liquid-glass-ios" style={{ ...pill, color: "#fbbf24" }}>
          <WifiOff size={14} /> {tr("Offline Mode")}
        </div>
      )}
    </div>,
    slot
  );
}

const pill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "7px",
  padding: "8px 14px",
  borderRadius: "999px",
  fontSize: "0.8rem",
  fontWeight: 700,
};
