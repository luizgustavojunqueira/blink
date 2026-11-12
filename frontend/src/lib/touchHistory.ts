import { useUiStore } from "../stores/ui";
import { isTextEntry } from "./touch";

const DEPTH = "blinkDepth";

const depthOf = (state: unknown): number | undefined =>
  (state as Record<string, number> | null)?.[DEPTH];

const paneDepth = () => useUiStore.getState().panes.length - 1;

const withDepth = (depth: number) => ({ ...window.history.state, [DEPTH]: depth });

export function leaveTopPane() {
  if (isTextEntry(document.activeElement)) document.activeElement.blur();
  const ui = useUiStore.getState();
  if (ui.mode !== "normal") ui.setMode("normal");
  ui.popPane();
}

export function startTouchHistory() {
  let depth = depthOf(window.history.state) ?? 0;
  let traversing = false;
  let queued = false;

  if (depthOf(window.history.state) === undefined) window.history.replaceState(withDepth(0), "");

  const settle = () => {
    queued = false;
    if (traversing) return;

    const target = paneDepth();
    while (depth < target) window.history.pushState(withDepth(++depth), "");
    if (depth > target) {
      traversing = true;
      window.history.go(target - depth);
    }
  };

  const onPopState = (e: PopStateEvent) => {
    depth = depthOf(e.state) ?? 0;
    if (!traversing) while (paneDepth() > depth) leaveTopPane();
    traversing = false;
    settle();
  };

  const onFullscreenChange = () => {
    if (document.fullscreenElement || document.visibilityState !== "visible") return;
    if (paneDepth() > 0) window.history.back();
  };

  const unsubscribe = useUiStore.subscribe((next, prev) => {
    if (queued || next.panes.length === prev.panes.length) return;
    queued = true;
    queueMicrotask(settle);
  });

  settle();
  window.addEventListener("popstate", onPopState);
  document.addEventListener("fullscreenchange", onFullscreenChange);

  return () => {
    unsubscribe();
    window.removeEventListener("popstate", onPopState);
    document.removeEventListener("fullscreenchange", onFullscreenChange);
  };
}
