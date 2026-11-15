import { useCallback, useEffect, useRef } from "react";
import { useUiStore, type UiState } from "../stores/ui";
import type { Pane, PaneType } from "../lib/pane/types";

export type PaneSelector<T> = (pane: Pane | undefined, ui: UiState) => T;

export function useCachedSelector<T>(
  select: (ui: UiState) => T,
  equals: (a: T, b: T) => boolean,
  initial: T,
): T {
  const committed = useRef<T>(initial);
  const cache = useRef<{ state: UiState | null; select: unknown; value: T }>({ state: null, select: null, value: initial });

  const value = useUiStore(
    useCallback(
      (s: UiState) => {
        if (cache.current.state === s && cache.current.select === select) return cache.current.value;
        const next = select(s);
        const kept = equals(committed.current, next) ? committed.current : next;
        cache.current = { state: s, select, value: kept };
        return kept;
      },
      [select, equals],
    ),
  );

  useEffect(() => {
    committed.current = value;
  }, [value]);

  return value;
}

export function usePaneValue<T>(paneId: string, select: PaneSelector<T>): T {
  return useUiStore(useCallback((s: UiState) => select(findPane(s, paneId), s), [paneId, select]));
}

const findPane = (s: UiState, paneId: string) => s.panes.find((p) => p.id === paneId);

export const paneIsActive: PaneSelector<boolean> = (pane, ui) => pane?.id === ui.activePaneId;

export const paneEditing: PaneSelector<boolean> = (pane, ui) =>
  pane?.id === ui.activePaneId && ui.mode === "insert";

export type VisiblePane = { id: string; type: PaneType };

const NO_PANES: VisiblePane[] = [];

const sameVisiblePanes = (a: VisiblePane[], b: VisiblePane[]) =>
  a.length === b.length && a.every((p, i) => p.id === b[i].id && p.type === b[i].type);

export function useVisiblePanes(count: number) {
  const select = useCallback(
    (s: UiState) => s.panes.slice(-count).map((p) => ({ id: p.id, type: p.type })),
    [count],
  );

  return useCachedSelector(select, sameVisiblePanes, NO_PANES);
}
