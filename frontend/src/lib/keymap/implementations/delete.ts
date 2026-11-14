import { removeSelection } from "../../removeSelection";
import { errorText } from "../../marks";
import { t } from "../../i18n";
import { useUiStore } from "../../../stores/ui";
import type { KeyBinding } from "../types";

export const deleteBindings: KeyBinding[] = [
  {
    id: "delete",
    keys: ["d d"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.delete",
    hint: { group: "item" },
    when: ({ pane }) =>
      pane.type === "list" && (pane.markedGuids.size > 0 || pane.selectedGuid !== null),
    run: ({ app, pane }) => {
      if (pane.type !== "list") return;
      void removeSelection(app, pane).then((error) => {
        if (error) app.ui.notify(useUiStore.getState().activePaneId, error);
      });
    },
  },
  {
    id: "undo",
    keys: ["u"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.undo",
    hint: { group: "item" },
    run: ({ app, pane }) => {
      app.items.undo().catch((err: unknown) => app.ui.notify(pane.id, errorText(err, t("error.undoFailed"))));
    },
  },
];
