import { memo } from "react";
import { useUiStore } from "../../stores/ui";
import {
  ROW_EDITING,
  ROW_FAILED,
  ROW_IN_RANGE,
  ROW_MARKED,
  ROW_SELECTED,
  failureMessage,
  useRowState,
} from "../../hooks/useRowState";
import { Group, type GetItemResponse } from "../../types/backend";
import { priorityColor, priorityMapper, statusColor, statusMapper } from "../../utils/status";
import { formatDue } from "../../lib/dates/due";
import { t } from "../../lib/i18n";
import { isTouch } from "../../lib/touch";
import { tapItem } from "../../lib/touchActions";
import { DUE_CELL, NO_DUE_SPACE, TAGS_CELL, dueClass, isDoneStatus, tagsAndDescription } from "./rowCells";
import RowEditor from "./rowEditor";

const markedBoxState = (
  isMarked: boolean,
  isSelected: boolean,
  isInVisualRange: boolean,
) => {
  if (isMarked) return "border-accent opacity-100";
  if (isInVisualRange) return "border-accent/60 opacity-100";
  if (isSelected) return "border-border opacity-100";
  return "border-border opacity-0 group-hover:opacity-100";
};

interface IItem {
  item: GetItemResponse;
  paneId: string;
}

const rowCells = (item: GetItemResponse, isDone: boolean) => (
  <>
    <span
      data-status
      className={`w-20 shrink-0 text-sm pointer-coarse:flex pointer-coarse:h-full pointer-coarse:w-16 pointer-coarse:items-center pointer-coarse:pl-4 ${statusColor[item.status] ?? "text-fg-dim"}`}
    >
      {statusMapper[item.status]}
    </span>

    <span className={`w-16 shrink-0 text-sm pointer-coarse:hidden ${priorityColor[item.priority] ?? "text-fg-dim"}`}>
      {item.priority !== "NORMAL" && priorityMapper[item.priority]}
    </span>

    <span className={`flex-3 truncate pointer-coarse:pl-2 ${isDone ? "text-fg-muted line-through" : "text-fg"}`}>
      {item.type === "GROUP" && <span className="mr-1 text-group">▸</span>}
      {item.title}
    </span>

    <div className={`${TAGS_CELL} gap-[1ch] truncate text-sm pointer-coarse:hidden ${item.due_date ? "" : NO_DUE_SPACE}`}>
      {tagsAndDescription(item.tags, item.description)}
    </div>

    {item.due_date && (
      <span
        title={item.due_date}
        className={`${DUE_CELL} pointer-coarse:hidden ${dueClass(item.due_date, isDone)}`}
      >
        {formatDue(item.due_date)}
      </span>
    )}
  </>
);

function RowFailure({ guid }: { guid: string }) {
  const message = useUiStore((s) => failureMessage(s.fieldStates, guid));
  if (message === null) return null;
  return (
    <span className="absolute inset-y-0 right-0 flex max-w-80 items-center bg-bg px-4 text-xs text-danger"><span className="truncate">● {t("common.failed", { error: message })}</span></span>
  );
}

function ItemComponent({ item, paneId }: IItem) {
  const isDone = isDoneStatus(item.status);

  const state = useRowState(paneId, item.guid);
  const isSelected = (state & ROW_SELECTED) !== 0;
  const isMarked = (state & ROW_MARKED) !== 0;
  const isInVisualRange = (state & ROW_IN_RANGE) !== 0;

  return (
    <li
      data-item-guid={item.guid}
      onClick={(e) => {
        if (isTouch()) {
          tapItem(paneId, item, e.target);
          return;
        }
        const ui = useUiStore.getState();
        ui.select(paneId, item.guid);
        const visual = ui.mode === "visual" && ui.activePaneId === paneId;
        if (ui.activePaneId !== paneId || (ui.mode !== "normal" && !visual)) ui.selectPane(paneId, "normal");
      }}
      onDoubleClick={() => {
        if (isTouch()) return;
        const ui = useUiStore.getState();
        ui.select(paneId, item.guid);
        ui.openChildPane(item.guid, item.type === Group ? "list" : "detail");
      }}
      className={[
        "group flex w-full flex-row items-center gap-3 py-1.5 pr-4",
        "pointer-coarse:h-12 pointer-coarse:gap-0 pointer-coarse:py-0",
        "pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]",
        "transition-colors",
        (state & (ROW_EDITING | ROW_FAILED)) !== 0 ? "relative" : "",
        isSelected
          ? "bg-bg-lighter duration-0"
          : isInVisualRange
            ? "bg-accent/10 duration-200"
            : "hover:bg-bg-soft duration-200",
      ].join(" ")}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-pressed={isMarked}
        aria-label={t("list.toggleMarked", { title: item.title })}
        onClick={(e) => {
          e.stopPropagation();
          useUiStore.getState().toggleMarked(paneId, item.guid);
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        className={[
          "pointer-coarse:hidden pointer-coarse:group-data-marking/list:flex pointer-coarse:group-data-marking/list:opacity-100 pointer-coarse:mr-0 pointer-coarse:ml-4 mx-2 flex size-4 shrink-0 items-center justify-center",
          "rounded-[3px] border bg-transparent",
          "transition-[opacity,border-color] duration-150 ease-out",
          markedBoxState(isMarked, isSelected, isInVisualRange),
        ].join(" ")}
      >
        <svg viewBox="0 0 12 12" className="size-3.5" fill="none" aria-hidden="true">
          <path
            d="M2 6.3L4.7 9L10 3.4"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength="1"
            className={[
              "stroke-accent [stroke-dasharray:1]",
              "transition-[stroke-dashoffset,opacity] duration-200 ease-out",
              isMarked
                ? "[stroke-dashoffset:0] opacity-100"
                : isInVisualRange
                  ? "[stroke-dashoffset:0] opacity-40"
                  : "[stroke-dashoffset:1] opacity-0",
            ].join(" ")}
          />
        </svg>
      </button>

      {(state & ROW_EDITING) !== 0 ? <RowEditor item={item} /> : rowCells(item, isDone)}

      {(state & ROW_FAILED) !== 0 && <RowFailure guid={item.guid} />}
    </li>
  );
}

const Item = memo(ItemComponent);

export default Item;
