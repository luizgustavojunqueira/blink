import { useUiStore } from "../stores/ui";
import type { GetItemResponse } from "../types/backend";
import { priorityMapper, statusMapper } from "../utils/status";
import { formatDateInput, parseDue } from "./dates/due";
import { ROW_FIELDS, type RowDraft, type RowField } from "./pane/types";
import { formatTagText, parseTagText } from "./tags/tagText";
import type { AppContext } from "./types";

export type ChoiceField = Extract<RowField, "status" | "priority">;

export const ROW_CHOICES: Record<ChoiceField, string[]> = {
  status: Object.keys(statusMapper),
  priority: Object.keys(priorityMapper),
};

export const isChoiceField = (field: RowField): field is ChoiceField => field in ROW_CHOICES;

const draftOf = (item: GetItemResponse): RowDraft => ({
  status: item.status,
  priority: item.priority,
  title: item.title,
  tags: formatTagText(item.tags ?? []),
  due_date: item.due_date ? formatDateInput(item.due_date) : "",
});

const parseField = (field: RowField, draft: string): string | string[] | null => {
  if (field === "title") return draft.trim() || null;
  if (field === "tags") return parseTagText(draft);
  if (field === "due_date") return draft.trim() === "" ? "" : parseDue(draft);
  return draft;
};

export function beginRowEdit(app: AppContext, paneId: string, guid: string) {
  const item = app.items.findItem(guid);
  if (!item) return;

  const { fieldStates, setFieldState, startRowEdit } = useUiStore.getState();
  for (const field of ROW_FIELDS) {
    const key = `${guid}:${field}`;
    if (fieldStates[key]?.status === "error") setFieldState(key, null);
  }

  startRowEdit(paneId, guid, draftOf(item));
}

export function saveRowEdit(app: AppContext, { dropInvalid = false } = {}) {
  const { rowEdit, rejectRowField, setMode } = useUiStore.getState();
  if (!rowEdit) return;

  const { guid, draft, initial } = rowEdit;
  const changes: [RowField, string | string[]][] = [];

  for (const field of ROW_FIELDS) {
    if (draft[field] === initial[field]) continue;
    const value = parseField(field, draft[field]);
    if (value !== null) changes.push([field, value]);
    else if (!dropInvalid) return rejectRowField(field);
  }

  setMode("normal");
  if (changes.length > 0) app.items.setFields(guid, Object.fromEntries(changes));
}

export function stepRowChoice(dir: 1 | -1) {
  const { rowEdit, setRowDraft } = useUiStore.getState();
  if (!rowEdit || !isChoiceField(rowEdit.field)) return;

  const options = ROW_CHOICES[rowEdit.field];
  const index = options.indexOf(rowEdit.draft[rowEdit.field]) + dir;
  setRowDraft(options[(index + options.length) % options.length]);
}

export function pickRowChoice(index: number) {
  const { rowEdit, setRowDraft } = useUiStore.getState();
  if (!rowEdit || !isChoiceField(rowEdit.field)) return;

  const option = ROW_CHOICES[rowEdit.field][index];
  if (option) setRowDraft(option);
}
