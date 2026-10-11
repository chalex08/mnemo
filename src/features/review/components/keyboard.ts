/** Keyboard helpers for the review hotkeys (desktop only; harmless on touch devices). */

/** Focus is in a text field, select, contenteditable or the code editor. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest(".monaco-editor")) return true;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** Focus is on a control that handles Space/Enter natively (so a global hotkey would double-fire). */
export function isNativeControlTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(target.closest("button, a[href], [role='button'], summary"));
}

/** True when the event should be ignored by global Space/Enter hotkeys. */
export function shouldIgnoreHotkey(event: KeyboardEvent): boolean {
  if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return true;
  return isTypingTarget(event.target) || isNativeControlTarget(event.target);
}

/** Drops focus from a control that is about to change meaning (e.g. after Skip). */
export function blurActiveElement() {
  if (typeof document === "undefined") return;
  const el = document.activeElement;
  if (el instanceof HTMLElement) el.blur();
}

/** Wide screens only — avoids popping the on-screen keyboard on phones. */
export function isDesktopViewport(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(min-width: 640px)").matches;
}
