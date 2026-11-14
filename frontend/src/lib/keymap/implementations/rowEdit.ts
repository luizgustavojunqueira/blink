import type { TextKey } from "../../i18n";
import {
  ROW_CHOICES,
  beginRowEdit,
  isChoiceField,
  pickRowChoice,
  saveRowEdit,
  stepRowChoice,
  type ChoiceField,
} from "../../rowEdit";
import type { KeyBinding, KeyQueryContext } from "../types";

const onChoice = ({ ui }: KeyQueryContext) => !!ui.rowEdit && isChoiceField(ui.rowEdit.field);

const pickBindings = (field: ChoiceField): KeyBinding[] =>
  ROW_CHOICES[field].map((option, index) => ({
    id: `rowEdit:${field}:${option}`,
    keys: [String(index + 1)],
    modes: ["edit"],
    scope: "list",
    description: `keymap.${field}.${option}` as TextKey,
    hint: { group: "item" },
    fixed: true,
    when: ({ ui }) => ui.rowEdit?.field === field,
    run: () => pickRowChoice(index),
  }));

export const rowEditBindings: KeyBinding[] = [
  {
    id: "rowEdit",
    keys: ["e"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.editInPlace",
    hint: { group: "item" },
    when: ({ pane }) => pane.type === "list" && pane.selectedGuid !== null,
    run: ({ app, pane }) => {
      if (pane.type !== "list" || !pane.selectedGuid) return;
      beginRowEdit(app, pane.id, pane.selectedGuid);
    },
  },
  {
    id: "rowEdit:save",
    keys: ["enter"],
    modes: ["edit"],
    scope: "list",
    description: "keymap.saveRow",
    hint: { group: "item" },
    fixed: true,
    run: ({ app }) => saveRowEdit(app),
  },
  {
    id: "rowEdit:next",
    keys: ["tab"],
    modes: ["edit"],
    scope: "list",
    description: "keymap.nextField",
    hint: { group: "nav" },
    fixed: true,
    run: ({ app }) => app.ui.moveRowField(1),
  },
  {
    id: "rowEdit:previous",
    keys: ["shift+tab"],
    modes: ["edit"],
    scope: "list",
    description: "keymap.previousField",
    hint: { group: "nav" },
    fixed: true,
    run: ({ app }) => app.ui.moveRowField(-1),
  },
  {
    id: "rowEdit:choice:next",
    keys: ["l", "arrowright"],
    modes: ["edit"],
    scope: "list",
    description: "keymap.nextValue",
    hint: { group: "item" },
    fixed: true,
    when: onChoice,
    run: () => stepRowChoice(1),
  },
  {
    id: "rowEdit:choice:previous",
    keys: ["h", "arrowleft"],
    modes: ["edit"],
    scope: "list",
    description: "keymap.previousValue",
    hint: { group: "item" },
    fixed: true,
    when: onChoice,
    run: () => stepRowChoice(-1),
  },
  ...pickBindings("status"),
  ...pickBindings("priority"),
];
