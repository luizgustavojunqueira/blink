import { formatDateInput, formatDateTime } from "../../lib/dates/due";
import { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { paneIsActive, usePaneValue, type PaneSelector } from "../../hooks/usePane";
import { groupsQuery, useItemHistory } from "../../hooks/useItems";
import { useUiStore } from "../../stores/ui";
import type { ItemHistoryEntry } from "../../types/backend";
import Breadcrumb from "../breadcrumb/breadcrumb";
import { t, type TextKey } from "../../lib/i18n";

const FIELD_LABELS: Record<string, TextKey> = {
  title: "field.title",
  description: "field.description",
  status: "field.status",
  priority: "field.priority",
  tags: "field.tags",
  parent: "field.parent",
  due: "field.due",
  created: "field.created",
  deleted: "field.deleted",
  restored: "field.restored",
};

const fieldLabel = (field: string) => (FIELD_LABELS[field] ? t(FIELD_LABELS[field]) : field);

type Names = ReadonlyMap<string, string>;

const NO_NAMES: Names = new Map();

interface IHistoryPane {
  paneId: string;
}

const selectItemGuid: PaneSelector<string> = (pane) => (pane?.type === "history" ? pane.itemGuid : "");

const formatTime = (at: string) => formatDateTime(at);

const change = (e: ItemHistoryEntry, names: Names) => {
  switch (e.field) {
    case "parent": {
      const name = (guid?: string | null) => (guid ? (names.get(guid) ?? guid) : t("common.none"));
      return `${name(e.old_value)} → ${name(e.new_value)}`;
    }
    case "created":
      return e.new_value ?? "";
    case "due_date": {
      const date = (v?: string | null) => (v ? formatDateInput(v) : t("common.none"));
      return `${date(e.old_value)} → ${date(e.new_value)}`;
    }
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
  names: Names;
}

const HistoryRow = memo(function HistoryRow({ paneId, entry, names }: IHistoryRow) {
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
      <span className="w-24 shrink-0 text-accent">{fieldLabel(entry.field)}</span>
      <span className="flex-1 truncate text-fg pointer-coarse:basis-full pointer-coarse:whitespace-normal">{change(entry, names)}</span>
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
  const movedEver = data?.some((e) => e.field === "parent") ?? false;
  const { data: groups } = useQuery({ ...groupsQuery(), enabled: movedEver });
  const names = useMemo<Names>(
    () => (groups ? new Map(groups.map((g) => [g.guid, g.title])) : NO_NAMES),
    [groups],
  );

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
            <HistoryRow key={entry.id} paneId={paneId} entry={entry} names={names} />
          ))}
        </ul>
      )}
    </div>
  );
}
