const QUERY = "(pointer: coarse)";

const media = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(QUERY) : null;

export const isTouch = () => media?.matches ?? false;

export function onTouchChange(listener: () => void) {
  media?.addEventListener("change", listener);
  return () => media?.removeEventListener("change", listener);
}

export const isTextEntry = (target: EventTarget | null): target is HTMLElement =>
  target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;

export function sendKey(key: string, target: EventTarget = document.activeElement ?? document.body) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}
