import { useUiStore } from "../../../stores/ui";
import { groupsQuery } from "../../../hooks/useItems";
import type { GetItemResponse } from "../../../types/backend";
import { blockedGroups, groupPaths, resolveGroup } from "../../moveTargets";
import { toPromptOption } from "../../promptOptions";
import { queryClient } from "../../queryClient";
import { leavePane, targetGuids } from "../../removeSelection";
import type { CommandDefinition } from "../types";
import { t } from "../../i18n";

type MoveOptions = { groups: GetItemResponse[] };

const activeList = () => {
  const state = useUiStore.getState();
  const pane = state.panes.find((p) => p.id === state.activePaneId);
  return pane?.type === "list" ? pane : undefined;
};

export const moveCommand: CommandDefinition<MoveOptions> = {
  id: "move",
  displayName: "move",
  description: "command.move",
  argCount: 1,
  when: ({ pane }) =>
    pane.type === "list" && (pane.markedGuids.size > 0 || pane.selectedGuid !== null),
  getOptions: (rawArgs, options) => {
    const pane = activeList();
    if (!pane || !options) return [];

    const filter = rawArgs.trim().toLowerCase();
    const blocked = blockedGroups(options.groups, targetGuids(pane));

    return groupPaths(options.groups)
      .filter((target) => !blocked.has(target.guid) && target.path.toLowerCase().includes(filter))
      .map((target) =>
        toPromptOption("COMMAND_ARG", {
          name: target.path,
          description: t("command.moveOption", { path: target.path }),
          value: target.path,
        }),
      );
  },
  execute: async ({ rawArgs, app }) => {
    const pane = activeList();
    if (!pane) return;

    const guids = targetGuids(pane);
    if (guids.length === 0) return { message: t("error.noItem") };
    if (rawArgs.trim() === "") return { message: t("error.groupRequired") };

    const groups = await queryClient.fetchQuery(groupsQuery());
    const target = resolveGroup(groups, guids, rawArgs);
    if (!target.ok) return { message: target.error };

    try {
      await app.items.bulkSetFields(guids, { parent_guid: target.guid });
    } catch (err) {
      return { message: err instanceof Error ? err.message : t("error.moveFailed") };
    }

    leavePane(app, pane, guids);
    await queryClient.invalidateQueries({ queryKey: ["items"] });

    return { shouldClearPrompt: true };
  },
};
