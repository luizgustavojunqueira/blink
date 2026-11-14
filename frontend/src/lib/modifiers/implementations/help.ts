import type { CommandDefinition } from "../../commands/types";
import { t } from "../../i18n";
import { toPromptOption } from "../../promptOptions";
import { descriptionModifier } from "./description";
import { dueModifier } from "./due";
import { orderModifier } from "./order";
import { priorityModifier } from "./priority";
import { statusModifier } from "./status";
import { tagModifier } from "./tag";

const OTHER_MODIFIERS = [
  statusModifier,
  priorityModifier,
  tagModifier,
  descriptionModifier,
  dueModifier,
  orderModifier,
];

export type ModifierPurpose = "filter" | "set";

export const helpOptions = (allowed?: readonly string[], purpose: ModifierPurpose = "filter") =>
  OTHER_MODIFIERS.filter((m) => !allowed || allowed.includes(m.id)).map((m) =>
    toPromptOption("MODIFIER", {
      name: m.id,
      description: t((purpose === "set" && m.fieldLabel) || m.description),
      value: m.id,
    }),
  );

export const helpModifier: CommandDefinition = {
  id: "?",
  displayName: "?",
  description: "modifier.help",
  getOptions: () => helpOptions(),
};
