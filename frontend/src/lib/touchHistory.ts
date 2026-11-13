import { useUiStore, type UiState } from "../stores/ui";
import { clearMarks, isMarking } from "./marks";
import { isTextEntry } from "./touch";

const DEPTH = "blinkDepth";

const depthOf = (state: unknown): number | undefined =>
  (state as Record<string, number> | null)?.[DEPTH];

const marking = (s: UiState) => isMarking(s.panes.find((p) => p.id === s.activePaneId));

const depthIn = (s: UiState) => s.panes.length - 1 + (marking(s) ? 1 : 0);

const uiDepth = () => depthIn(useUiStore.getState());

function leaveTop() {
  if (marking(useUiStore.getState())) clearMarks();
  else leaveTopPane();
}

const withDepth = (depth: number) => ({ ...window.history.state, [DEPTH]: depth });

function clearTypedPrompt() {
  const ui = useUiStore.getState();
  const pane = ui.panes.find((p) => p.id === ui.activePaneId);
  if (pane?.type === "list" && pane.prompt !== "") ui.escape();
}

export function leaveTopPane() {
  if (isTextEntry(document.activeElement)) document.activeElement.blur();
  const ui = useUiStore.getState();
  if (ui.mode !== "normal") ui.setMode("normal");
  ui.popPane();
  clearTypedPrompt();
}

export function startTouchHistory() {
  let depth = depthOf(window.history.state) ?? 0;
  let traversing = false;
  let queued = false;

  if (depthOf(window.history.state) === undefined) window.history.replaceState(withDepth(0), "");

  const settle = () => {
    queued = false;
    if (traversing) return;

    const target = uiDepth();
    while (depth < target) window.history.pushState(withDepth(++depth), "");
    if (depth > target) {
      traversing = true;
      window.history.go(target - depth);
    }
  };

  const onPopState = (e: PopStateEvent) => {
    depth = depthOf(e.state) ?? 0;
    if (!traversing) while (uiDepth() > depth) leaveTop();
    traversing = false;
    settle();
  };

  const unsubscribe = useUiStore.subscribe((next, prev) => {
    if (queued || next.panes === prev.panes || depthIn(next) === depthIn(prev)) return;
    queued = true;
    queueMicrotask(settle);
  });

  settle();
  window.addEventListener("popstate", onPopState);

  return () => {
    unsubscribe();
    window.removeEventListener("popstate", onPopState);
  };
}
