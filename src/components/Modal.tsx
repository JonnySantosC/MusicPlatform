// A small window over the app: closes on Escape or a click outside.
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({
  title,
  icon,
  onClose,
  children,
}: {
  title: string;
  icon?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus?.({ preventScroll: true });
  }, []);

  // A button that turns itself off drops the focus: Escape must still close.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !panel.current?.contains(e.target as Node)) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="palette sheet"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation(); // app shortcuts stay off while a window is open
          if (e.key === "Escape") onClose();
        }}
      >
        <header>
          {icon}
          <h2>{title}</h2>
          <button className="btn-glass sheet-close" aria-label="Close" onClick={onClose}>
            <X size={15} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
