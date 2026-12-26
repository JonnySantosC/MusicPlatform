import { tr, said } from "../i18n";
export interface ToastMessage {
  id: number;
  text: string;
  tone?: "info" | "success" | "warn";
  /** A button on the toast, such as Undo. */
  action?: { label: string; run: () => void };
}

type Listener = (toasts: ToastMessage[]) => void;

let toasts: ToastMessage[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

function emit() {
  const snapshot = [...toasts];
  listeners.forEach((fn) => fn(snapshot));
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function pushToast(
  text: string,
  tone: ToastMessage["tone"] = "info",
  action?: ToastMessage["action"],
  // Leave time to reach an Undo button.
  stays = action ? 6000 : 2600
) {
  const item: ToastMessage = { id: nextId++, text: said(text), tone, action };
  toasts = [...toasts.slice(-3), item];
  emit();
  window.setTimeout(() => dismissToast(item.id), stays);
  return item.id;
}

export const pushUndo = (text: string, undo: () => void) =>
  pushToast(text, "info", { label: tr("Undo"), run: undo });

export function subscribeToasts(fn: Listener) {
  listeners.add(fn);
  fn([...toasts]);
  return () => {
    listeners.delete(fn);
  };
}