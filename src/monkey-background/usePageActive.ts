import { useEffect, useState } from "react";

export function usePageActive() {
  const [active, setActive] = useState(
    typeof document !== "undefined"
      ? document.visibilityState === "visible"
      : true
  );

  useEffect(() => {
    const onChange = () =>
      setActive(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () =>
      document.removeEventListener("visibilitychange", onChange);
  }, []);

  return active;
}
