import { memo, useCallback, useEffect, useRef } from "react";
import { paneIsActive, usePaneValue, type PaneSelector } from "../../hooks/usePane";
import { useItemHistory } from "../../hooks/useItems";
import { useUiStore } from "../../stores/ui";
import type { ItemHistoryEntry } from "../../types/backend";
import Breadcrumb from "../breadcrumb/breadcrumb";
import { t, type TextKey } from "../../lib/i18n";

interface IHistoryPane {
  paneId: string;
}

const selectItemGuid: PaneSelector<string> = (pane) => (pane?.type === "history" ? pane.itemGuid : "");

const pad = (n: number) => String(n).padStart(2, "0");

const formatTime = (at: string) => {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

const change = (e: ItemHistoryEntry) => {
  switch (e.field) {
    case "created":
      return e.new_value ?? "";
    case "deleted":
    case "restored":
      return "";
    default:
      return `${e.old_value ?? t("common.none")} → ${e.new_value ?? t("common.none")}`;
  }
};

interface IHistoryRow {
  paneId: string;
  entry: ItemHistoryEntry;
}

const HistoryRow = memo(function HistoryRow({ paneId, entry }: IHistoryRow) {
  const ref = useRef<HTMLLIElement>(null);
  const selectRowAction = useUiStore((s) => s.selectRow);
  const rowId = String(entry.id);
  const select = useCallback<PaneSelector<boolean>>(
    (pane) => pane?.type === "history" && pane.selectedRow === rowId,
    [rowId],
  );
  const isSelected = usePaneValue(paneId, select);

  useEffect(() => {
    if (isSelected) ref.current?.scrollIntoView?.({ block: "nearest" });
  }, [isSelected]);

  return (
    <li
      ref={ref}
      data-row-id={rowId}
      aria-selected={isSelected}
      onClick={() => selectRowAction(paneId, rowId)}
      className={`flex min-w-0 items-baseline gap-3 px-4 py-0.5 pointer-coarse:flex-wrap pointer-coarse:gap-y-0 pointer-coarse:py-2 ${isSelected ? "bg-bg-lighter" : "hover:bg-bg-soft"}`}
    >
      <span className="w-32 shrink-0 text-xs text-fg-muted">{formatTime(entry.at)}</span>
      <span className="w-24 shrink-0 truncate text-xs text-fg-dim">{who(entry)}</span>
      <span className="w-24 shrink-0 text-accent">{t(`field.${entry.field}` as TextKey)}</span>
      <span className="flex-1 truncate text-fg pointer-coarse:basis-full pointer-coarse:whitespace-normal">{change(entry)}</span>
    </li>
  );
});

const who = (entry: ItemHistoryEntry) => {
  if (entry.agent) return t("history.agent", { name: entry.agent });
  return entry.actor ?? t("history.removedUser");
};

export default function HistoryPane({ paneId }: IHistoryPane) {
  const isActive = usePaneValue(paneId, paneIsActive);
  const itemGuid = usePaneValue(paneId, selectItemGuid);
  const { data, isLoading, isError } = useItemHistory(itemGuid);

  return (
    <div
      className={`w-full h-full flex flex-col border pointer-coarse:border-0 p-4 text-sm pointer-coarse:p-0 pointer-coarse:*:first:px-4 transition-colors duration-75 ${
        isActive ? "border-b-accent" : "border-bg"
      }`}
    >
      <Breadcrumb paneId={paneId} />
      {isLoading && <span className="px-4 pt-4 text-fg-muted">{t("common.loading")}</span>}
      {isError && <span className="px-4 pt-4 text-danger">{t("history.loadFailed")}</span>}
      {data && data.length === 0 && <span className="px-4 pt-4 text-fg-muted">{t("history.empty")}</span>}
      {data && data.length > 0 && (
        <ul className="flex-1 overflow-y-auto">
          {data.map((entry) => (
            <HistoryRow key={entry.id} paneId={paneId} entry={entry} />
          ))}
        </ul>
      )}
    </div>
  );
}
