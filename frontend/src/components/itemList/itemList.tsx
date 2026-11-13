import { useItems } from "../../hooks/useItems";
import Loading from "../loading";
import Prompt from "../prompt/prompt";
import Item from "./item";
import SelectionScroller from "./selectionScroller";
import MarkedOffscreen from "./markedOffscreen";
import GroupPrefetcher from "./groupPrefetcher";
import { useEffect, useRef } from "react";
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
const CHUNK_ROWS = 100;

const selectFilter: PaneSelector<GetItemRequest> = (pane) =>
  pane?.type === "list" ? pane.filter : EMPTY_FILTER;

const selectMarking: PaneSelector<boolean> = (pane) =>
  pane?.type === "list" && pane.markedGuids.size > 0;

interface IItemList {
  paneId: string;
}

export function ItemList({ paneId }: IItemList) {
  const filter = usePaneValue(paneId, selectFilter);
  const isActive = usePaneValue(paneId, paneIsActive);
  const marking = usePaneValue(paneId, selectMarking);
  const longPress = useLongPressMark(paneId);
  const setRendered = useUiStore((s) => s.setRendered);

  const { data: items = EMPTY_ITEMS, isFetching, isPlaceholderData, isError } = useItems(filter);

  const renderedKey = items.map((item) => `${item.guid}:${item.type}`).join(",");

  useEffect(() => {
    const guids: string[] = [];
    const types: Record<string, ItemType> = {};

    for (const entry of renderedKey ? renderedKey.split(",") : []) {
      const sep = entry.lastIndexOf(":");
      const guid = entry.slice(0, sep);
      guids.push(guid);
      types[guid] = entry.slice(sep + 1);
    }

    setRendered(paneId, guids, types);
  }, [renderedKey, paneId, setRendered]);

  const listRef = useRef<HTMLDivElement>(null);
  useFilterFlip(listRef, items, filter, CHUNK_ROWS);
  useMarkingSlide(listRef, marking);

  const chunks = [];
  for (let start = 0; start < items.length; start += CHUNK_ROWS) {
    const rows = items.slice(start, start + CHUNK_ROWS);
    chunks.push(
      <ul
        key={start}
        className="[content-visibility:auto]"
        style={{ containIntrinsicSize: `auto calc(${rows.length} * var(--row-h))` }}
      >
        {rows.map((item) => (
          <Item key={item.guid} item={item} paneId={paneId} />
        ))}
      </ul>,
    );
  }

  return (
    <div
      className={`w-full h-full flex flex-col border pointer-coarse:border-0 transition-colors duration-75 ${isActive ? "border-b-accent" : "border-bg"}`}
    >
      <Prompt paneId={paneId} />
      <div className="flex items-center justify-between px-5 pointer-coarse:px-4">
        <Breadcrumb paneId={paneId} />
        <MarkedOffscreen paneId={paneId} listRef={listRef} />
      </div>

      <div className="@container flex-1 overflow-y-auto pointer-coarse:overflow-x-hidden">
        {isFetching && !isPlaceholderData && <Loading />}

        {isError && <div className="px-4 py-2 text-urgent text-sm">{t("could not load items")}</div>}

        <div ref={listRef} className="group/list" data-marking={marking || undefined} {...longPress}>
          {chunks}
        </div>

        <SelectionScroller paneId={paneId} listRef={listRef} />
        <GroupPrefetcher paneId={paneId} />

        {!isFetching && items.length === 0 && (
          <div className="px-4 py-6 text-fg-muted text-sm">{t("no items")}</div>
        )}
      </div>
    </div>
  );
}
