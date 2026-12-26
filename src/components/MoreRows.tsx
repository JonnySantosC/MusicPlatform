import { useEffect, useRef } from "react";
import { tr } from "../i18n";

/** Brings the next rows as the end of a long list comes near, or when pressed. */
export function MoreRows({ onMore }: { onMore: () => void }) {
  const mark = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const end = mark.current;
    if (!end || !("IntersectionObserver" in window)) return;
    const watcher = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onMore();
      },
      { root: end.closest("main"), rootMargin: "0px 0px 600px 0px" }
    );
    watcher.observe(end);
    return () => watcher.disconnect();
  }, [onMore]);
  return (
    <button ref={mark} type="button" className="btn-glass pill" style={{ alignSelf: "center" }} onClick={onMore}>
      {tr("Show more")}
    </button>
  );
}
