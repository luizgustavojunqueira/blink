import { useUiStore } from "../../../stores/ui";
import { Archived, Done } from "../../../types/backend";
import type { CommandDefinition } from "../types";
import { t } from "../../i18n";
import { clearPaneMarks } from "../../marks";

export const archiveCommand: CommandDefinition = {
  id: "archive",
  displayName: "archive",
  description: "command.archive",
  when: ({ pane }) => pane.type === "list",
  execute: async ({ app }) => {
    const state = useUiStore.getState();
    const pane = state.panes.find((p) => p.id === state.activePaneId);
    if (!pane || pane.type !== "list") return;

    const scope = pane.markedGuids.size > 0 ? [...pane.markedGuids] : pane.renderedGuids;
    const done = scope.filter((guid) => app.items.findItem(guid)?.status === Done);
    if (done.length === 0) return { message: t("error.nothingToArchive") };

    try {
      await app.items.bulkSetFields(done, { status: Archived });
    } catch (err) {
      return { message: err instanceof Error ? err.message : t("error.archiveFailed") };
    }

    if (pane.markedGuids.size > 0) clearPaneMarks(pane.id);
    return { shouldClearPrompt: true };
  },
};
