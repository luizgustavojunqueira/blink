import type { KeyBinding } from "../types";

export const visualMode: KeyBinding[] = [
  {
    id: "visualMode",
    keys: ["v"],
    modes: ["normal", "visual"],
    scope: "list",
    description: "keymap.visual",
    when: ({ pane }) => pane.type === "list" && pane.selectedGuid !== null,
    run: ({ app, pane }) => {
      if (pane.type === "list" && pane.selectedGuid !== null) {
        app.ui.toggleVisual(pane.selectedGuid);
      }
    },
  },
];
