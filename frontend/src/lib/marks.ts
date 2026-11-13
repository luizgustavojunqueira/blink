import { useUiStore } from "../stores/ui";
import type { ListPane, Pane } from "./pane/types";

export const isMarking = (pane: Pane | undefined): pane is ListPane =>
  pane?.type === "list" && pane.markedGuids.size > 0;

export function clearMarks() {
  useUiStore.setState((s) => ({
    panes: s.panes.map((p) =>
      p.id === s.activePaneId && isMarking(p) ? { ...p, markedGuids: new Set(), anchorGuid: null } : p,
    ),
  }));
}
