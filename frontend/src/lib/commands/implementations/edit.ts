import { activePane } from "../../pane/active";
import { targetGuids } from "../../removeSelection";
import { clearPaneMarks } from "../../marks";
import {
  DESCRIPTION_MODIFIER,
  HELP_MODIFIER,
  PRIORITY_MODIFIER,
  STATUS_MODIFIER,
  TAG_MODIFIER,
  TYPE_MODIFIER,
  DUE_MODIFIER,
} from "../../modifiers/delimiters";
import { singleDue } from "../../modifiers/implementations/due";
import { modifierOptions } from "../../modifiers/options";
import { parseModifiers } from "../../modifiers/parse";
import type { ItemPatch } from "../../types";
import type { ItemPriority, ItemStatus } from "../../../types/backend";
import type { CommandDefinition } from "../types";
import { only } from "./utils";
import { t } from "../../i18n";

const EDIT_MODIFIERS = [
  STATUS_MODIFIER,
  PRIORITY_MODIFIER,
  TAG_MODIFIER,
  DESCRIPTION_MODIFIER,
  DUE_MODIFIER,
  HELP_MODIFIER,
];

export const editCommand: CommandDefinition = {
  id: "edit",
  displayName: "edit",
  description: "command.edit",
  strictArgPosition: false,
  when: ({ pane }) =>
    pane.type === "list" && (pane.markedGuids.size > 0 || pane.selectedGuid !== null),
  modifiers: EDIT_MODIFIERS,
  getOptions: modifierOptions(EDIT_MODIFIERS, "set"),
  execute: async ({ rawArgs, app }) => {
    const pane = activePane();
    if (!pane || pane.type !== "list") return;

    const guids = targetGuids(pane);
    if (guids.length === 0) return { message: t("error.noItem") };

    const result = parseEdit(rawArgs, guids.length);

    if (!result.ok) {
      return { message: result.error };
    }

    const updated = await app.items.bulkSetFields(guids, result.patch);

    if (updated.length === 0) {
      return { message: t("error.nothingChanged") };
    }

    if (pane.markedGuids.size > 0) clearPaneMarks(pane.id);
    return { shouldClearPrompt: true };
  },
};

type ParseEditResult = { ok: true; patch: ItemPatch } | { ok: false; error: string };

export function parseEdit(raw: string, numItems: number): ParseEditResult {
  const { text, values, invalid } = parseModifiers(raw);

  const description = values[DESCRIPTION_MODIFIER][0];

  if (numItems > 1) {
    if (text !== "") {
      return { ok: false, error: t("error.editManyTitles") };
    }

    if (description !== undefined) {
      return { ok: false, error: t("error.editManyDescriptions") };
    }
  }

  if (values[TYPE_MODIFIER].length > 0 || invalid[TYPE_MODIFIER].length > 0) {
    return { ok: false, error: t("error.editType") };
  }

  const status = only(values[STATUS_MODIFIER], invalid[STATUS_MODIFIER], t("field.status"));
  if (!status.ok) return status;

  const priority = only(values[PRIORITY_MODIFIER], invalid[PRIORITY_MODIFIER], t("field.priority"));
  if (!priority.ok) return priority;

  const tags = values[TAG_MODIFIER];

  const due = singleDue(values[DUE_MODIFIER], invalid[DUE_MODIFIER]);
  if (!due.ok) return due;

  const patch: ItemPatch = {
    title: text || undefined,
    description,
    status: status.value as ItemStatus | undefined,
    priority: priority.value as ItemPriority | undefined,
    tags: tags.length > 0 ? tags : undefined,
    due_date: due.value,
  };

  if (Object.values(patch).every((value) => value === undefined)) {
    return { ok: false, error: t("error.nothingToEdit") };
  }

  return { ok: true, patch };
}
