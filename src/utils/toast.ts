export interface ToastMessage {
  id: number;
  text: string;
  tone?: "info" | "success" | "warn";
}

type Listener = (toasts: ToastMessage[]) => void;

let toasts: ToastMessage[] = [];
const listeners = new Set<Listener>();
let nextId = 1;

function emit() {
  const snapshot = [...toasts];
  listeners.forEach((fn) => fn(snapshot));
}

export function pushToast(text: string, tone: ToastMessage["tone"] = "info") {
  const item: ToastMessage = { id: nextId++, text, tone };
  toasts = [...toasts.slice(-3), item];
  emit();
  window.setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id);
    emit();
  }, 2600);
}

export function subscribeToasts(fn: Listener) {
  listeners.add(fn);
  fn([...toasts]);
  return () => {
    listeners.delete(fn);
  };
}