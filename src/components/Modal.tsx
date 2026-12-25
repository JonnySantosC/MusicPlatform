// A small window over the app: closes on Escape or a click outside.
import { useCallback, useRef, type ReactNode } from "react";
import { useSwipeDown } from "../useSwipe";
import { useDialogFocus } from "../useDialogFocus";
import { useLostEscape } from "../useLostEscape";
import { X } from "lucide-react";
import { tr } from "../i18n";

export function Modal({
  title,
  icon,
  onClose,
  className,
  swipeDown,
  children,
}: {
  title: string;
  icon?: ReactNode;
  onClose: () => void;
  /** Extra classes for the window itself, for one that looks different. */
  className?: string;
  /** Also closes on a swipe down, for a sheet that reads as something you can push away. */
  swipeDown?: boolean;
  children: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useDialogFocus(panel);

  // A button that turns itself off drops the focus: Escape must still close.
  useLostEscape(panel, onClose);

  const { ref: holdSwipe, ...swipe } = useSwipeDown(onClose);
  const attach = useCallback(
    (el: HTMLDivElement | null) => {
      panel.current = el;
      const release = swipeDown ? holdSwipe(el) : undefined;
      return () => {
        release?.();
        panel.current = null;
      };
    },
    [swipeDown, holdSwipe]
  );

  return (
    <div className={`palette-backdrop${className ? " light" : ""}`} onClick={onClose}>
      <div
        ref={attach}
        {...(swipeDown ? swipe : {})}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={className ? `palette sheet ${className}` : "palette sheet"}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          e.stopPropagation(); // app shortcuts stay off while a window is open
          if (e.key === "Escape") onClose();
        }}
      >
        <header>
          {icon}
          <h2>{title}</h2>
          <button className="btn-glass sheet-close" aria-label={tr("Close")} onClick={onClose}>
            <X size={15} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
