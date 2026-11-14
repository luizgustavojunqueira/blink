import { clearPaneMarks, errorText } from "../../marks";
import {
  Archived,
  Canceled,
  Done,
  InProgress,
  ToDo,
  type ItemStatus,
} from "../../../types/backend";
import { t, type TextKey } from "../../i18n";
import type { KeyBinding } from "../types";

const statusToKey = {
  [ToDo]: "1",
  [InProgress]: "2",
  [Done]: "3",
  [Canceled]: "4",
  [Archived]: "5",
};

const updateStatusBinds = (status: ItemStatus): KeyBinding => ({
  id: `updateTo:${status}`,
  keys: [statusToKey[status]],
  modes: ["normal"],
  scope: "list",
  description: `keymap.status.${status}` as TextKey,
  hint: {
    group: "item",
  },
  when: ({ pane }) => {
    return (
      pane.type === "list" &&
      pane.markedGuids.size === 0 &&
      pane.selectedGuid !== null &&
      pane.selectedGuid !== undefined
    );
  },
  run: ({ app, pane }) => {
    if (pane.type !== "list") return;
    if (pane.selectedGuid) app.items.setField(pane.selectedGuid, "status", status);
  },
});

const bulkUpdateStatusBinds = (status: ItemStatus): KeyBinding => ({
  id: `bulkUpdateTo:${status}`,
  keys: [`${statusToKey[status]}`],
  modes: ["normal"],
  scope: "list",
  description: `keymap.bulk.${status}` as TextKey,
  hint: {
    group: "item",
  },
  when: ({ pane }) => {
    return pane.type === "list" && pane.markedGuids.size > 0;
  },
  run: ({ app, pane }) => {
    if (pane.type !== "list") return;
    if (pane.markedGuids.size === 0) return;
    app.items.bulkSetFields([...pane.markedGuids], { status }).then(
      () => clearPaneMarks(pane.id),
      (err: unknown) => app.ui.notify(pane.id, errorText(err, t("common.saveFailed"))),
    );
  },
});

export const statusKeyBindings: KeyBinding[] = Object.keys(statusToKey).map((s) =>
  updateStatusBinds(s),
);

export const bulkUpdateStatusBindings: KeyBinding[] = Object.keys(statusToKey).map((s) =>
  bulkUpdateStatusBinds(s),
);
