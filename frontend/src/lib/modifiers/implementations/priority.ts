import {
  High,
  Low,
  Normal,
  Urgent,
} from "../../../types/backend";
import { PRIORITY_MODIFIER } from "../delimiters";
import type { CommandDefinition } from "../../commands/types";
import { t, type TextKey } from "../../i18n";
import { toPromptOption } from "../../promptOptions";
import { VALID_PRIORITY } from "../../validator";
import { extractDelimited } from "../extract";

const PRIORITY_LIST: { name: string; description: TextKey; value: string }[] = [
  { name: "Low", description: "priority.LOW", value: Low },
  {
    name: "Normal",
    description: "priority.NORMAL",
    value: Normal,
  },
  { name: "High", description: "priority.HIGH", value: High },
  {
    name: "Urgent",
    description: "priority.URGENT",
    value: Urgent,
  },
];

export const priorityModifier: CommandDefinition = {
  id: PRIORITY_MODIFIER,
  displayName: PRIORITY_MODIFIER,
  description: "modifier.filterPriority",
  fieldLabel: "modifier.priority",
  getOptions: (rawArgs) => {
    const filter = rawArgs.trim().toUpperCase();

    return PRIORITY_LIST.filter((o) => o.value.toUpperCase().includes(filter)).map((o) =>
      toPromptOption("PRIORITY", {
        name: o.name,
        description: t(o.description),
        value: o.value,
      }),
    );
  },
  extract: (raw) => extractDelimited(raw, PRIORITY_MODIFIER, VALID_PRIORITY),
};
