import { useSyncExternalStore } from "react";

const watch = (changed: () => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
};

/** Whether the page's body has a class, redrawn when that changes. */
export function useBodyClass(name: string): boolean {
  return useSyncExternalStore(watch, () => document.body.classList.contains(name));
}
