import { useUiStore } from "../stores/ui";
import {
  Done,
  Group,
  InProgress,
  ToDo,
  type GetItemResponse,
  type ItemStatus,
} from "../types/backend";
import { getAppContext, getItemActions } from "./appContext";
import { COMMAND_PREFIX } from "./commands/registry";
import { newId } from "./id";
import { TAG_MODIFIER } from "./modifiers/delimiters";
import { createDetailPane } from "./pane/factories";
import { clearMarks, isMarking } from "./marks";
import { removeSelection } from "./removeSelection";
import { isTouch, sendKey } from "./touch";
import { leaveTopPane } from "./touchHistory";

const NEXT_STATUS: Partial<Record<ItemStatus, ItemStatus>> = { [ToDo]: InProgress, [InProgress]: Done };

export function tapItem(paneId: string, item: GetItemResponse, target: EventTarget) {
  const ui = useUiStore.getState();
  const pane = ui.panes.find((p) => p.id === paneId);

  if (isMarking(pane)) {
    ui.toggleMarked(paneId, item.guid);
    return;
  }

  if (target instanceof Element && target.closest("[data-status]")) {
    getItemActions().setField(item.guid, "status", NEXT_STATUS[item.status] ?? ToDo);
    return;
  }

  if (ui.mode !== "normal") ui.setMode("normal");
  ui.select(paneId, item.guid);
  ui.openChildPane(item.guid, item.type === Group ? "list" : "detail");
}

export function tapRow(paneId: string, rowId: string) {
  const { mode, selectRow } = useUiStore.getState();
  selectRow(paneId, rowId);
  if (isTouch() && mode === "normal") sendKey("Enter", document.body);
}

const activePane = () => {
  const { panes, activePaneId } = useUiStore.getState();
  return panes.find((p) => p.id === activePaneId);
};

export function startPrompt(text: string) {
  const ui = useUiStore.getState();
  ui.setPrompt(text);
  ui.enterInsert();
}

const dropCommand = () => {
  const pane = activePane();
  if (pane?.type === "list" && pane.prompt.startsWith(COMMAND_PREFIX)) useUiStore.getState().setPrompt("");
};

export function cancelTyping() {
  sendKey("Escape");
  if (useUiStore.getState().mode !== "insert") return dropCommand();

  setTimeout(() => {
    sendKey("Escape");
    dropCommand();
  });
}

export function confirmTyping() {
  if (activePane()?.type === "detail") (document.activeElement as HTMLElement | null)?.blur();
  else sendKey("Enter");
}

export function insertText(text: string) {
  document.execCommand("insertText", false, text);
}

export function insertTag() {
  const el = document.activeElement;
  const before = el instanceof HTMLTextAreaElement ? el.value.slice(0, el.selectionStart) : "";
  insertText(/\S$/.test(before) ? ` ${TAG_MODIFIER}` : TAG_MODIFIER);
}

export function openGroupDetail() {
  const pane = activePane();
  if (pane?.type === "list" && pane.parentGuid) {
    useUiStore.getState().pushPane(createDetailPane(newId(), pane.parentGuid));
  }
}

export function setMarkedStatus(status: ItemStatus) {
  const pane = activePane();
  if (pane?.type !== "list") return;
  void getItemActions().bulkSetFields([...pane.markedGuids], { status });
  clearMarks();
}

export function deleteMarked() {
  const pane = activePane();
  if (isMarking(pane)) void removeSelection(getAppContext(), pane);
}

export async function deleteOpenItem() {
  const pane = activePane();
  if (pane?.type !== "detail") return;
  const guid = pane.itemGuid;

  leaveTopPane();
  let parent = activePane();
  if (parent?.type === "list" && parent.parentGuid === guid) {
    leaveTopPane();
    parent = activePane();
  }
  if (parent?.type !== "list") return;

  useUiStore.getState().select(parent.id, guid);
  await removeSelection(getAppContext(), { ...parent, selectedGuid: guid, markedGuids: new Set() });
}
