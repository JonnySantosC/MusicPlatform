import { useEffect, useState } from "react";
import { CheckCircle2, Info, AlertTriangle } from "lucide-react";
import { useUiStore } from "../store/ui";
import { dismissToast, subscribeToasts, type ToastMessage } from "../utils/toast";

export function ToastHost() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => subscribeToasts(setToasts), []);
  // In full screen the controls are at the bottom, so messages show up top.
  const fullScreen = useUiStore((s) => s.nowPlayingOpen);

  if (toasts.length === 0) return null;

  return (
    <div
      role="status"
      className={fullScreen ? "toasts-up" : undefined}
      style={{
        position: "fixed",
        bottom: "clamp(96px, 12vh, 136px)",
        right: "clamp(16px, 2vw, 32px)",
        // Above everything, Car mode included.
        zIndex: 450,
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        pointerEvents: "none",
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="toast-item liquid-glass-ios"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "9px",
            padding: "10px 14px",
            borderRadius: "14px",
            fontSize: "0.84rem",
            fontWeight: 600,
            color: "#ffffff",
            boxShadow: "0 14px 40px rgba(0,0,0,0.55)",
          }}
        >
          {t.tone === "success" ? (
            <CheckCircle2 size={16} color="#6ee7b7" />
          ) : t.tone === "warn" ? (
            <AlertTriangle size={16} color="#fbbf24" />
          ) : (
            <Info size={16} color="#93c5fd" />
          )}
          <span>{t.text}</span>
          {t.action && (
            <button
              className="btn-glass"
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
              style={{
                pointerEvents: "auto",
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "0.76rem",
                fontWeight: 800,
                color: "#ffffff",
              }}
            >
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}