import type { GetItemRequest, GetItemResponse, ItemType } from "../../types/backend";

export type PaneType = "list" | "detail" | "settings" | "profile" | "history";

export type ListPane = {
  id: string;
  type: "list";
  prompt: string;
  parentGuid: string | null;
  selectedGuid: string | null;
  renderedGuids: string[];
  markedGuids: Set<string>;
  anchorGuid: string | null;
  renderedTypes: Record<string, ItemType>;
  filter: GetItemRequest;
};

export type DetailPane = {
  id: string;
  type: "detail";
  itemGuid: string;
  selectedField: DetailField | null;
};

export type ConfigPane = {
  id: string;
  type: "settings";
  selectedRow: string | null;
};

export type ProfilePane = {
  id: string;
  type: "profile";
  selectedRow: string | null;
};

export type HistoryPane = {
  id: string;
  type: "history";
  itemGuid: string;
  selectedRow: string | null;
};

export type Pane = ListPane | DetailPane | ConfigPane | ProfilePane | HistoryPane;

type EditableField = keyof Omit<GetItemResponse, "guid" | "type">;

export const DETAIL_FIELDS = [
  "title",
  "description",
  "tags",
  "status",
  "priority",
  "due_date",
] as const satisfies readonly EditableField[];

export type DetailField = (typeof DETAIL_FIELDS)[number];

export const ROW_FIELDS = [
  "status",
  "priority",
  "title",
  "tags",
  "due_date",
] as const satisfies readonly DetailField[];

export type RowField = (typeof ROW_FIELDS)[number];

export type RowDraft = Record<RowField, string>;

export type RowEdit = {
  paneId: string;
  guid: string;
  field: RowField;
  initial: RowDraft;
  draft: RowDraft;
  invalid: RowField | null;
};
