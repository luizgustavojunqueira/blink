import { useEffect, useSyncExternalStore } from "react";
import { startTouchHistory } from "../lib/touchHistory";
import { isTextEntry, isTouch, onTouchChange } from "../lib/touch";
import { useUiStore } from "../stores/ui";

const never = () => false;

export const useTouch = () => useSyncExternalStore(onTouchChange, isTouch, never);

function followVisualViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;
  const root = document.documentElement;

  const sync = () => {
    root.style.setProperty("--app-h", `${viewport.height}px`);
    root.style.setProperty("--app-top", `${viewport.offsetTop}px`);
  };

  sync();
  viewport.addEventListener("resize", sync);
  viewport.addEventListener("scroll", sync);
  return () => {
    viewport.removeEventListener("resize", sync);
    viewport.removeEventListener("scroll", sync);
    root.style.removeProperty("--app-h");
    root.style.removeProperty("--app-top");
  };
}

function leaveInsertOnBlur() {
  const onFocusOut = (e: FocusEvent) => {
    if (!isTextEntry(e.target)) return;
    setTimeout(() => {
      if (!document.hasFocus() || isTextEntry(document.activeElement)) return;
      if (useUiStore.getState().mode === "insert") useUiStore.getState().setMode("normal");
    });
  };
  document.addEventListener("focusout", onFocusOut);
  return () => document.removeEventListener("focusout", onFocusOut);
}

export function useFullscreen(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const enter = () => {
      if (document.fullscreenElement) return;
      document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => {});
    };
    document.addEventListener("click", enter, true);
    return () => document.removeEventListener("click", enter, true);
  }, [enabled]);
}

export function useTouchShell(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const stops = [followVisualViewport(), leaveInsertOnBlur(), startTouchHistory()];
    return () => stops.forEach((stop) => stop?.());
  }, [enabled]);
}
