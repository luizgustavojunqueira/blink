import { useItems } from "../../hooks/useItems";
import Loading from "../loading";
import Prompt from "../prompt/prompt";
import Item from "./item";
import SelectionScroller from "./selectionScroller";
import MarkedOffscreen from "./markedOffscreen";
import ItemCount from "./itemCount";
import GroupPrefetcher from "./groupPrefetcher";
import { memo, startTransition, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { guidIndex } from "../../lib/guidIndex";
import { useQueryClient } from "@tanstack/react-query";
import { itemsQuery } from "../../hooks/useItems";
import { PREFETCH_DELAY_MS } from "./groupPrefetcher";
import { CHUNKS_PER_IDLE, CHUNK_ROWS, EAGER_CHUNKS, chunksOf, nextChunks } from "./chunks";
import { paneIsActive, usePaneValue, type PaneSelector } from "../../hooks/usePane";
import { useUiStore } from "../../stores/ui";
import type { GetItemRequest, GetItemResponse, ItemType } from "../../types/backend";
import Breadcrumb from "../breadcrumb/breadcrumb";
import { useFilterFlip } from "../../hooks/useFilterFlip";
import { useLongPressMark } from "../../hooks/useLongPress";
import { useMarkingSlide } from "../../hooks/useMarkingSlide";
import { t } from "../../lib/i18n";

const EMPTY_FILTER: GetItemRequest = {};
const EMPTY_ITEMS: GetItemResponse[] = [];

const selectFilter: PaneSelector<GetItemRequest> = (pane) =>
  pane?.type === "list" ? pane.filter : EMPTY_FILTER;

const selectMarking: PaneSelector<boolean> = (pane) =>
  pane?.type === "list" && pane.markedGuids.size > 0;

const Placeholder = memo(function Placeholder({ rows }: { rows: number }) {
  return <ul aria-hidden style={{ height: `calc(${rows} * var(--row-h))` }} />;
});

const selectSelectedChunk: PaneSelector<number> = (pane) => {
  if (pane?.type !== "list" || !pane.selectedGuid) return 0;
  return Math.max(0, Math.floor(guidIndex(pane.renderedGuids, pane.selectedGuid) / CHUNK_ROWS));
};

const idle = (run: () => void) => {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(run, { timeout: 100 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(run, 0);
  return () => clearTimeout(id);
};

const Chunk = memo(function Chunk({ rows, paneId }: { rows: GetItemResponse[]; paneId: string }) {
  return (
    <ul
      className="[content-visibility:auto]"
      style={{ containIntrinsicSize: `auto calc(${rows.length} * var(--row-h))` }}
    >
      {rows.map((item) => (
        <Item key={item.guid} item={item} paneId={paneId} />
      ))}
    </ul>
  );
});


interface IItemList {
  paneId: string;
}

export function ItemList({ paneId }: IItemList) {
  const filter = usePaneValue(paneId, selectFilter);
  const isActive = usePaneValue(paneId, paneIsActive);
  const marking = usePaneValue(paneId, selectMarking);
  const longPress = useLongPressMark(paneId);
  const setRendered = useUiStore((s) => s.setRendered);

  const client = useQueryClient();
  const [settled, setSettled] = useState(filter);
  useEffect(() => {
    if (settled === filter) return;
    const timer = setTimeout(() => setSettled(filter), PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [filter, settled]);
  const enabled =
    isActive || settled === filter || client.getQueryData(itemsQuery(filter).queryKey) !== undefined;

  const { data = EMPTY_ITEMS, isFetching, isPending, isError } = useItems(filter, enabled);
  const items = useDeferredValue(data);

  const renderedKey = useMemo(() => items.map((item) => `${item.guid}:${item.type}`).join(","), [items]);

  useEffect(() => {
    const guids: string[] = [];
    const types: Record<string, ItemType> = {};

    for (const entry of renderedKey ? renderedKey.split(",") : []) {
      const sep = entry.lastIndexOf(":");
      const guid = entry.slice(0, sep);
      guids.push(guid);
      types[guid] = entry.slice(sep + 1) as ItemType;
    }

    setRendered(paneId, guids, types);
  }, [renderedKey, paneId, setRendered]);

  const listRef = useRef<HTMLDivElement>(null);
  useFilterFlip(listRef, items, filter, CHUNK_ROWS);
  useMarkingSlide(listRef, marking);

  const previousChunks = useRef<GetItemResponse[][] | undefined>(undefined);
  const chunkRows = useMemo(() => chunksOf(items, previousChunks.current), [items]);
  useEffect(() => {
    previousChunks.current = chunkRows;
  }, [chunkRows]);

  const selectedChunk = usePaneValue(paneId, selectSelectedChunk);
  const [mounted, setMounted] = useState(() => ({ parent: filter.parent_id, chunks: new Set<number>() }));
  const mountedChunks = mounted.parent === filter.parent_id ? mounted.chunks : null;
  const progressive = chunkRows.length > EAGER_CHUNKS;
  const isMounted = (n: number) =>
    !progressive || Math.abs(n - selectedChunk) <= 1 || (mountedChunks?.has(n) ?? false);

  useEffect(() => {
    if (!progressive) return;
    const have = mountedChunks ?? new Set<number>();
    const batch = nextChunks(chunkRows.length, selectedChunk, have, CHUNKS_PER_IDLE);
    if (batch.length === 0) return;
    return idle(() =>
      startTransition(() =>
        setMounted({ parent: filter.parent_id, chunks: new Set([...have, ...batch]) }),
      ),
    );
  }, [progressive, mountedChunks, chunkRows.length, selectedChunk, filter.parent_id]);

  return (
    <div
      className={`w-full h-full flex flex-col border pointer-coarse:border-0 transition-colors duration-75 ${isActive ? "border-b-accent" : "border-bg"}`}
    >
      <Prompt paneId={paneId} />
      <div className="flex items-center justify-between px-5 pointer-coarse:px-4">
        <Breadcrumb paneId={paneId} />
        <div className="flex shrink-0 items-center gap-3">
          <MarkedOffscreen paneId={paneId} listRef={listRef} />
          <ItemCount paneId={paneId} />
        </div>
      </div>

      <div className="@container flex-1 overflow-y-auto pointer-coarse:overflow-x-hidden">
        {isFetching && isPending && <Loading />}

        {isError && <div className="px-4 py-2 text-urgent text-sm">{t("list.loadFailed")}</div>}

        <div ref={listRef} className="group/list" data-marking={marking || undefined} {...longPress}>
          {chunkRows.map((rows, n) =>
            isMounted(n) ? (
              <Chunk key={n * CHUNK_ROWS} rows={rows} paneId={paneId} />
            ) : (
              <Placeholder key={n * CHUNK_ROWS} rows={rows.length} />
            ),
          )}
        </div>

        <SelectionScroller paneId={paneId} listRef={listRef} />
        <GroupPrefetcher paneId={paneId} />

        {!isFetching && !isPending && items.length === 0 && (
          <div className="px-4 py-6 text-fg-muted text-sm">{t("list.empty")}</div>
        )}
      </div>
    </div>
  );
}
