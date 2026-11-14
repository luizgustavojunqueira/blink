import { Group, Task } from "../../../types/backend";
import { TYPE_MODIFIER } from "../delimiters";
import type { CommandDefinition } from "../../commands/types";
import { t, type TextKey } from "../../i18n";
import { toPromptOption } from "../../promptOptions";
import { VALID_TYPE } from "../../validator";
import { extractDelimited } from "../extract";

const TYPE_LIST: { name: string; description: TextKey; value: string }[] = [
  { name: "Task", description: "type.TASK", value: Task },
  {
    name: "Group",
    description: "type.GROUP",
    value: Group,
  },
];

export const typeModifier: CommandDefinition = {
  id: TYPE_MODIFIER,
  displayName: TYPE_MODIFIER,
  description: "modifier.filterType",
  getOptions: (rawArgs) => {
    const filter = rawArgs.trim().toUpperCase();

    return TYPE_LIST.filter((o) => o.value.toUpperCase().includes(filter)).map((o) =>
      toPromptOption("TYPE", {
        name: o.name,
        description: t(o.description),
        value: o.value,
      }),
    );
  },
  extract: (raw) => extractDelimited(raw, TYPE_MODIFIER, VALID_TYPE),
};
