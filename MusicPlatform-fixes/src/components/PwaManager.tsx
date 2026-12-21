import { useEffect, useState } from "react";
import { Download, RefreshCw, WifiOff } from "lucide-react";
import { pushToast } from "../utils/toast";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function PwaManager() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setDeferredPrompt(null);
      pushToast("Aura Music installed!", "success");
    };
    const onOnline = () => {
      setOffline(false);
      pushToast("Back online", "success");
    };
    const onOffline = () => {
      setOffline(true);
      pushToast("Offline mode — cached music still works", "warn");
    };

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

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    let registration: ServiceWorkerRegistration | null = null;
    let reloaded = false;

    const onControllerChange = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => {
        registration = reg;
        if (reg.waiting) setUpdateReady(true);
        reg.addEventListener("updatefound", () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setUpdateReady(true);
            }
          });
        });
      })
      .catch(() => {
        // service worker optional in dev
      });

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange
      );
      void registration;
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

  function handleUpdate() {
    navigator.serviceWorker.getRegistration().then((reg) => {
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: "SKIP_WAITING" });
        setUpdateReady(false);
      } else {
        window.location.reload();
      }
    });
  }

  if (!deferredPrompt && !updateReady && !offline) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: "14px",
        right: "16px",
        zIndex: 130,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        alignItems: "flex-end",
      }}
    >
      {updateReady && (
        <button
          onClick={handleUpdate}
          className="btn-glass btn-glass-active"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",
            padding: "8px 14px",
            borderRadius: "999px",
            fontSize: "0.8rem",
            fontWeight: 700,
          }}
        >
          <RefreshCw size={14} /> New Update Available — Reload
        </button>
      )}

      {deferredPrompt && (
          <button
            onClick={handleInstall}
            className="btn-glass btn-glass-active install-app-button"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",
            padding: "8px 14px",
            borderRadius: "999px",
            fontSize: "0.8rem",
            fontWeight: 700,
          }}
        >
          <Download size={14} /> Install Aura Music App
        </button>
      )}

      {offline && (
        <div
          className="liquid-glass-ios"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "7px",
            padding: "7px 12px",
            borderRadius: "999px",
            fontSize: "0.78rem",
            fontWeight: 600,
            color: "#fbbf24",
          }}
        >
          <WifiOff size={14} /> Offline Mode
        </div>
      )}
    </div>
  );
}