/** On a touch screen, puts the on-screen keyboard away once what was typed has been sent. */
export function putKeyboardAway() {
  if (typeof window === "undefined" || !window.matchMedia?.("(pointer: coarse)").matches) return;
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
}
