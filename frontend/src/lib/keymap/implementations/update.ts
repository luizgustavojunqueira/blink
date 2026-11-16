import { STATUS_KEYS } from "../statusKeys";
import { clearPaneMarks, errorText } from "../../marks";
import type { ItemStatus } from "../../../types/backend";
import { t, type TextKey } from "../../i18n";
import type { KeyBinding } from "../types";


const updateStatusBinds = (status: ItemStatus): KeyBinding => ({
  id: `updateTo:${status}`,
  keys: [STATUS_KEYS[status]],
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
  keys: [`${STATUS_KEYS[status]}`],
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

export const statusKeyBindings: KeyBinding[] = (Object.keys(STATUS_KEYS) as ItemStatus[]).map((s) =>
  updateStatusBinds(s),
);

export const bulkUpdateStatusBindings: KeyBinding[] = (Object.keys(STATUS_KEYS) as ItemStatus[]).map((s) =>
  bulkUpdateStatusBinds(s),
);
