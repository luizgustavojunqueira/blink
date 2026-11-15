import { Group, Task } from "../../../types/backend";
import type { KeyBinding } from "../types";

export const paneNavigation: KeyBinding[] = [
  {
    id: "list:l:group",
    keys: ["l", "arrowright"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.enterGroup",
    hint: { group: "nav" },
    when: ({ pane, itemType }) => {
      return (
        pane.type === "list" &&
        pane.selectedGuid !== null &&
        pane.selectedGuid !== undefined &&
        itemType === Group
      );
    },
    run: ({ app, pane, itemType }) => {
      if (pane.type !== "list" || !pane.selectedGuid) return;
      if (!itemType || itemType !== Group) return;
      app.ui.openChildPane(pane.selectedGuid, "list");
    },
  },
  {
    id: "list:l:detail",
    keys: ["l", "arrowright", "enter"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.enterDetails",
    hint: { group: "nav" },
    when: ({ pane, itemType }) => {
      return (
        pane.type === "list" &&
        pane.selectedGuid !== null &&
        pane.selectedGuid !== undefined &&
        itemType === Task
      );
    },
    run: ({ app, pane, itemType }) => {
      if (pane.type !== "list" || !pane.selectedGuid) return;
      if (!itemType || itemType !== Task) return;
      app.ui.openChildPane(pane.selectedGuid, "detail");
    },
  },
  {
    id: "list:enter",
    keys: ["enter"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.enterDetails",
    hint: { group: "nav" },
    when: ({ pane, itemType }) => {
      return (
        pane.type === "list" &&
        pane.selectedGuid !== null &&
        pane.selectedGuid !== undefined &&
        itemType === Group
      );
    },
    run: ({ app, pane, itemType }) => {
      if (pane.type !== "list" || !pane.selectedGuid || itemType !== Group) return;

      app.ui.openChildPane(pane.selectedGuid, "detail");
    },
  },
  {
    id: "list:h",
    keys: ["h", "arrowleft"],
    modes: ["normal"],
    scope: "global",
    description: "keymap.popPane",
    hint: { group: "nav" },
    when: ({ ui }) => {
      return ui.panes.length > 1;
    },
    run: ({ app }) => {
      app.ui.popPane();
    },
  },
  {
    id: "list:ctrll",
    keys: ["ctrl+l", "ctrl+arrowright"],
    modes: ["normal"],
    scope: "global",
    description: "keymap.rightPane",
    hint: { group: "nav" },
    when: ({ ui }) => {
      const activePaneIdx = ui.panes.findIndex((p) => p.id === ui.activePaneId);
      return activePaneIdx >= 0 && activePaneIdx < ui.panes.length - 1;
    },
    run: ({ app }) => {
      app.ui.moveRight();
    },
  },
  {
    id: "list:ctrlh",
    keys: ["ctrl+h", "ctrl+arrowleft"],
    modes: ["normal"],
    scope: "global",
    description: "keymap.leftPane",
    hint: { group: "nav" },
    when: ({ ui }) => {
      const activePaneIdx = ui.panes.findIndex((p) => p.id === ui.activePaneId);
      return ui.panes.length > 1 && activePaneIdx > Math.max(0, ui.panes.length - 2);
    },
    run: ({ app }) => {
      app.ui.moveLeft();
    },
  },
];
