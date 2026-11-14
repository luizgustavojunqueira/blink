import type { KeyBinding } from "../types";
import {
  Archived,
  Canceled,
  Done,
  High,
  InProgress,
  Low,
  Normal,
  ToDo,
  Urgent,
  type ItemPriority,
  type ItemStatus,
} from "../../../types/backend";
import type { TextKey } from "../../i18n";

export const detailPageNavigation: KeyBinding[] = [
  {
    id: "detail:insert",
    keys: ["i"],
    modes: ["normal"],
    scope: "detail",
    description: "keymap.edit",
    when: ({ pane }) => {
      return (
        pane.type === "detail" &&
        (pane.selectedField === "title" ||
          pane.selectedField === "description" ||
          pane.selectedField === "tags" ||
          pane.selectedField === "due_date")
      );
    },
    run: ({ app }) => app.ui.enterInsert(),
  },
  {
    id: "detail:down",
    keys: ["j", "arrowdown"],
    modes: ["normal"],
    scope: "detail",
    hint: { group: "nav" },
    description: "keymap.nextField",
    when: ({ pane }) => {
      return pane.type === "detail";
    },
    run: ({ app, pane }) => {
      if (pane.type !== "detail") return;
      app.ui.moveField(1);
    },
  },
  {
    id: "detail:up",
    keys: ["k", "arrowup"],
    modes: ["normal"],
    scope: "detail",
    hint: { group: "nav" },
    description: "keymap.previousField",
    when: ({ pane }) => {
      return pane.type === "detail";
    },
    run: ({ app, pane }) => {
      if (pane.type !== "detail") return;
      app.ui.moveField(-1);
    },
  },
  {
    id: "detail:history",
    keys: ["l", "arrowright"],
    modes: ["normal"],
    scope: "detail",
    hint: { group: "nav" },
    description: "keymap.history",
    when: ({ pane }) => pane.type === "detail",
    run: ({ app }) => app.ui.openHistory(),
  },
];

const statusToKey = {
  [ToDo]: "1",
  [InProgress]: "2",
  [Done]: "3",
  [Canceled]: "4",
  [Archived]: "5",
};

const updateStatusBinds = (status: ItemStatus): KeyBinding => ({
  id: `detail:status:${status}`,
  keys: [statusToKey[status]],
  modes: ["normal"],
  scope: "detail",
  description: `keymap.status.${status}` as TextKey,
  hint: {
    group: "item",
  },
  when: ({ pane }) => {
    return pane.type === "detail" && pane.selectedField === "status";
  },
  run: ({ app, pane }) => {
    if (pane.type !== "detail" || pane.selectedField !== "status") return;
    if (pane.itemGuid) app.items.setField(pane.itemGuid, "status", status);
  },
});

export const detailStatusKeyBindings: KeyBinding[] = Object.keys(statusToKey).map((s) =>
  updateStatusBinds(s),
);

const priorityToKey = {
  [Low]: "1",
  [Normal]: "2",
  [High]: "3",
  [Urgent]: "4",
};

const updatePriorityBinds = (priority: ItemPriority): KeyBinding => ({
  id: `detail:priority:${priority}`,
  keys: [priorityToKey[priority]],
  modes: ["normal"],
  scope: "detail",
  description: `keymap.priority.${priority}` as TextKey,
  hint: {
    group: "item",
  },
  when: ({ pane }) => {
    return pane.type === "detail" && pane.selectedField === "priority";
  },
  run: ({ app, pane }) => {
    if (pane.type !== "detail" || pane.selectedField !== "priority") return;
    if (pane.itemGuid) app.items.setField(pane.itemGuid, "priority", priority);
  },
});

export const detailPriorityKeyBindings: KeyBinding[] = Object.keys(priorityToKey).map((s) =>
  updatePriorityBinds(s),
);
