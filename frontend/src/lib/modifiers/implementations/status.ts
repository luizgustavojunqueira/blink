import { Archived, Canceled, Done, InProgress, ToDo } from "../../../types/backend";
import { STATUS_MODIFIER } from "../delimiters";
import type { CommandDefinition } from "../../commands/types";
import { t, type TextKey } from "../../i18n";
import { toPromptOption } from "../../promptOptions";
import { VALID_STATUS } from "../../validator";
import { extractDelimited } from "../extract";

const STATUS_LIST: { name: string; description: TextKey; value: string }[] = [
  {
    name: "To Do",
    description: "status.TODO",
    value: ToDo,
  },
  {
    name: "In Progress",
    description: "status.IN_PROGRESS",
    value: InProgress,
  },
  {
    name: "Done",
    description: "status.DONE",
    value: Done,
  },
  {
    name: "Canceled",
    description: "status.CANCELED",
    value: Canceled,
  },
  {
    name: "Archived",
    description: "status.ARCHIVED",
    value: Archived,
  },
];

export const statusModifier: CommandDefinition = {
  id: STATUS_MODIFIER,
  displayName: STATUS_MODIFIER,
  description: "modifier.filterStatus",
  fieldLabel: "modifier.status",
  getOptions: (rawArgs) => {
    const filter = rawArgs.trim().toUpperCase();

    return STATUS_LIST.filter((o) => o.value.toUpperCase().includes(filter)).map((o) =>
      toPromptOption("STATUS", {
        name: o.name,
        description: t(o.description),
        value: o.value,
      }),
    );
  },
  extract: (raw) => extractDelimited(raw, STATUS_MODIFIER, VALID_STATUS),
};
