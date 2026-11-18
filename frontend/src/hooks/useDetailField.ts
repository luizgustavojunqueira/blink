import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { getItemActions } from "../lib/appContext";
import { isTouch } from "../lib/touch";
import { useUiStore } from "../stores/ui";
import { usePaneValue, type PaneSelector } from "./usePane";
import type { DetailField } from "../lib/pane/types";

interface UseDetailFieldOptions {
  paneId: string;
  itemGuid: string;
  field: DetailField;
  value: string;
  parse?: (draft: string) => string | string[] | null;
  rejectEmpty?: boolean;
  allowNewline?: boolean;
}

const TEXT_FIELDS: readonly DetailField[] = ["title", "description", "tags", "due_date"];

function leaveField(paneId: string, dir: 1 | -1) {
  const ui = useUiStore.getState();
  ui.setMode("normal");
  ui.moveField(dir);
  const pane = useUiStore.getState().panes.find((p) => p.id === paneId);
  if (pane?.type === "detail" && pane.selectedField && TEXT_FIELDS.includes(pane.selectedField)) {
    ui.selectPane(paneId, "insert");
  }
}

export function useDetailField({
  paneId,
  itemGuid,
  field,
  value,
  parse,
  rejectEmpty = false,
  allowNewline = false,
}: UseDetailFieldOptions) {
  const selectPane = useUiStore((s) => s.selectPane);
  const selectField = useUiStore((s) => s.selectField);
  const setMode = useUiStore((s) => s.setMode);
  const selectEditing = useCallback<PaneSelector<boolean>>(
    (pane, ui) =>
      pane?.id === ui.activePaneId &&
      ui.mode === "insert" &&
      pane.type === "detail" &&
      pane.selectedField === field,
    [field],
  );

  const editing = usePaneValue(paneId, selectEditing);
  const [edit, setEdit] = useState<{ item: string; text: string } | null>(null);
  const draft = editing && edit?.item === itemGuid ? edit.text : value;
  const setDraft = useCallback((text: string) => setEdit({ item: itemGuid, text }), [itemGuid]);
  const sentDraft = useRef<string | null>(null);

  useEffect(() => {
    if (!editing) setEdit(null);
  }, [editing]);

  useEffect(() => {
    sentDraft.current = null;
  }, [value]);

  useEffect(() => {
    if (editing) sentDraft.current = null;
  }, [editing]);

  const commit = useCallback((): boolean => {
    if (rejectEmpty && draft.trim() === "") {
      setDraft(value);
      return true;
    }
    if (draft === value || sentDraft.current === draft) return true;

    const parsed = parse ? parse(draft) : draft;
    if (parsed === null) return false;

    sentDraft.current = draft;
    getItemActions().setField(itemGuid, field, parsed);
    return true;
  }, [draft, value, field, itemGuid, parse, rejectEmpty, setDraft]);

  const requestEdit = useCallback(() => {
    setDraft(value);
    selectPane(paneId, "insert");
    selectField(paneId, field);
  }, [paneId, field, value, selectPane, selectField, setDraft]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === "Escape") setDraft(value);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const el = e.currentTarget;
        const down = e.key === "ArrowDown";
        const rest = down ? el.value.slice(el.selectionEnd ?? el.value.length) : el.value.slice(0, el.selectionStart ?? 0);
        if (allowNewline && rest.includes("\n")) return;

        e.preventDefault();
        e.stopPropagation();
        if (!commit()) return;
        leaveField(paneId, down ? 1 : -1);
        return;
      }
      if (e.key !== "Enter") return;

      e.stopPropagation();

      if (allowNewline && isTouch()) return;

      if (allowNewline && (e.ctrlKey || e.metaKey || e.altKey)) {
        e.preventDefault();
        const el = e.currentTarget;
        const pos = el.selectionStart ?? draft.length;
        setDraft(`${draft.slice(0, pos)}\n${draft.slice(pos)}`);
        requestAnimationFrame(() => el.setSelectionRange(pos + 1, pos + 1));
        return;
      }

      e.preventDefault();
      if (commit()) setMode("normal");
    },
    [allowNewline, commit, draft, value, setMode, setDraft, paneId],
  );

  return { draft, setDraft, editing, commit, requestEdit, onKeyDown };
}
