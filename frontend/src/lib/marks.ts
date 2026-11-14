import { useUiStore } from "../stores/ui";
import type { ListPane, Pane } from "./pane/types";

export const isMarking = (pane: Pane | undefined): pane is ListPane =>
  pane?.type === "list" && pane.markedGuids.size > 0;

export const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function clearPaneMarks(paneId: string) {
  useUiStore.setState((s) => ({
    panes: s.panes.map((p) =>
      p.id === paneId && isMarking(p) ? { ...p, markedGuids: new Set(), anchorGuid: null } : p,
    ),
  }));
}

export function clearMarks() {
  useUiStore.setState((s) => ({
    panes: s.panes.map((p) =>
      p.id === s.activePaneId && isMarking(p) ? { ...p, markedGuids: new Set(), anchorGuid: null } : p,
    ),
  }));
}
