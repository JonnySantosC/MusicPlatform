/** A light tick under the finger, where the phone offers one (an iPhone does not). */
export function tick() {
  try {
    navigator.vibrate?.(10);
  } catch {}
}
