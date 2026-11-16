import { useUiStore } from "../../stores/ui";
import type { ListPane, Pane } from "./types";

export function activePane(): Pane | undefined {
  const { panes, activePaneId } = useUiStore.getState();
  return panes.find((p) => p.id === activePaneId);
}

export function activeList(): ListPane | undefined {
  const pane = activePane();
  return pane?.type === "list" ? pane : undefined;
}
