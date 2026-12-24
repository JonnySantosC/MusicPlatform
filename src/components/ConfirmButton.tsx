import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { tr } from "../i18n";

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> {
  onConfirm: () => void;
  /** Shown (and read aloud) after the first click. */
  confirmLabel?: string;
  children: ReactNode;
}

/** A button for destructive actions: the first click asks, the second does it. */
export function ConfirmButton({
  onConfirm,
  confirmLabel = tr("Sure?"),
  children,
  style,
  title,
  "aria-label": ariaLabel,
  ...rest
}: Props) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(id);
  }, [armed]);

  return (
    <button
      {...rest}
      type="button"
      title={armed ? tr("Click again to confirm") : title}
      aria-label={armed ? tr("{confirmLabel} Click again to confirm", { confirmLabel }) : ariaLabel}
      onBlur={() => setArmed(false)}
      onClick={(e) => {
        e.stopPropagation();
        if (!armed) {
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
      style={
        armed
          ? {
              ...style,
              width: "auto",
              minWidth: style?.width,
              padding: "0 10px",
              background: "rgba(255, 80, 100, 0.45)",
              borderColor: "rgba(255, 120, 140, 0.9)",
              color: "#ffffff",
              fontSize: "0.72rem",
              fontWeight: 700,
              whiteSpace: "nowrap",
            }
          : style
      }
    >
      {armed ? confirmLabel : children}
    </button>
  );
}
