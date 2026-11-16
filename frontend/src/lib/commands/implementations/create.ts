import { activePane } from "../../pane/active";
import { Normal, Task, ToDo, type CreateItemRequest, type ItemPriority, type ItemStatus, type ItemType } from "../../../types/backend";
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
import type { CommandDefinition } from "../types";
import { only } from "./utils";
import { t } from "../../i18n";

const CREATE_MODIFIERS = [
  STATUS_MODIFIER,
  PRIORITY_MODIFIER,
  TAG_MODIFIER,
  DESCRIPTION_MODIFIER,
  TYPE_MODIFIER,
  DUE_MODIFIER,
  HELP_MODIFIER,
];

export const createCommand: CommandDefinition = {
  id: "create",
  displayName: "create",
  description: "command.create",
  strictArgPosition: false,
  when: ({ pane }) => pane.type === "list",
  modifiers: CREATE_MODIFIERS,
  getOptions: modifierOptions(CREATE_MODIFIERS, "set"),
  execute: async ({ rawArgs, app }) => {
    const pane = activePane();
    if (!pane || pane.type !== "list") return;

    const result = parseCreate(rawArgs);

    if (!result.ok) {
      return { message: result.error };
    }

    result.req.parent_guid = pane.parentGuid ?? undefined;

    await app.items.create(result.req);

    return { shouldClearPrompt: true };
  },
};

type ParseCreateResult = { ok: true; req: CreateItemRequest } | { ok: false; error: string };

export function parseCreate(raw: string): ParseCreateResult {
  const { text, values, invalid } = parseModifiers(raw);

  if (text === "") {
    return { ok: false, error: t("error.titleRequired") };
  }

  const status = only(values[STATUS_MODIFIER], invalid[STATUS_MODIFIER], t("field.status"));
  if (!status.ok) return status;

  const priority = only(values[PRIORITY_MODIFIER], invalid[PRIORITY_MODIFIER], t("field.priority"));
  if (!priority.ok) return priority;

  const type = only(values[TYPE_MODIFIER], invalid[TYPE_MODIFIER], t("field.type"));
  if (!type.ok) return type;

  const due = singleDue(values[DUE_MODIFIER], invalid[DUE_MODIFIER]);
  if (!due.ok) return due;

  return {
    ok: true,
    req: {
      title: text,
      description: values[DESCRIPTION_MODIFIER][0],
      tags: values[TAG_MODIFIER],
      status: (status.value as ItemStatus | undefined) ?? ToDo,
      priority: (priority.value as ItemPriority | undefined) ?? Normal,
      type: (type.value as ItemType | undefined) ?? Task,
      due_date: due.value || undefined,
    },
  };
}
