import type { TextKey } from "../../i18n";
import { copyText } from "../../clipboard";
import { isBuiltinTheme } from "../../theme";
import { parseRowId, themeRowId, type RowRef } from "../../config/rowId";
import { useAgentsStore } from "../../config/agents";
import { AGENT_NEW_ROW_ID } from "../../config/rowId";
import { ANIMATION_SETTINGS } from "../../motion";
import { LANGUAGE_SETTINGS } from "../../i18n";
import type { AppContext } from "../../types";
import type { Pane } from "../../pane/types";
import type { KeyBinding, KeyQueryContext } from "../types";

const rowOf = (pane: Pane): RowRef | null =>
  pane.type === "settings" ? parseRowId(pane.selectedRow) : null;

const onRow =
  (test: (row: RowRef) => boolean) =>
  ({ pane }: KeyQueryContext) => {
    const row = rowOf(pane);
    return !!row && test(row);
  };

const isCustomTheme = (row: RowRef) =>
  row.kind === "theme" && !isBuiltinTheme(row.name);

function moveRow(
  app: AppContext,
  pane: Pane,
  to: (index: number, last: number) => number,
) {
  if (pane.type !== "settings") return;
  const rows = app.config.rows();
  if (rows.length === 0) return;

  const index = rows.findIndex((r) => r.id === pane.selectedRow);
  const next = Math.min(
    Math.max(to(index, rows.length - 1), 0),
    rows.length - 1,
  );
  app.ui.selectRow(pane.id, rows[next].id);
}

const nav = (
  id: string,
  keys: string[],
  description: TextKey,
  to: (index: number, last: number) => number,
): KeyBinding => ({
  id,
  keys,
  modes: ["normal"],
  scope: "settings",
  description,
  hint: { group: "nav" },
  fixed: true,
  run: ({ app, pane }) => moveRow(app, pane, to),
});

export const configPaneBindings: KeyBinding[] = [
  nav("config:down", ["j", "arrowdown"], "keymap.nextRow", (i) =>
    i === -1 ? 0 : i + 1,
  ),
  nav("config:up", ["k", "arrowup"], "keymap.previousRow", (i, last) =>
    i === -1 ? last : i - 1,
  ),
  nav(
    "config:pagedown",
    ["ctrl+d", "ctrl+arrowdown"],
    "keymap.pageDown",
    (i) => (i === -1 ? 0 : i + 5),
  ),
  nav("config:pageup", ["ctrl+u", "ctrl+arrowup"], "keymap.pageUp", (i, last) =>
    i === -1 ? last : i - 5,
  ),
  nav("config:top", ["g g"], "keymap.top", () => 0),
  nav("config:bottom", ["G"], "keymap.bottom", (_, last) => last),
  {
    id: "config:apply",
    keys: ["enter", "space"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.useTheme",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "theme"),
    run: ({ app, pane }) => {
      const row = rowOf(pane);
      if (row?.kind === "theme") app.config.setTheme(row.name);
    },
  },
  {
    id: "config:cycleAnimations",
    keys: ["enter", "space"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.animations",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "animations"),
    run: ({ app }) => {
      const current = app.config.get().animations;
      const next = ANIMATION_SETTINGS[(ANIMATION_SETTINGS.indexOf(current) + 1) % ANIMATION_SETTINGS.length];
      app.config.setAnimations(next);
    },
  },
  {
    id: "config:cycleLanguage",
    keys: ["enter", "space"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.language",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "language"),
    run: ({ app }) => {
      const current = app.config.get().language;
      const next = LANGUAGE_SETTINGS[(LANGUAGE_SETTINGS.indexOf(current) + 1) % LANGUAGE_SETTINGS.length];
      app.config.setLanguage(next);
    },
  },
  {
    id: "config:edit",
    keys: ["i", "enter"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.edit",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "key" || row.kind === "color" || row.kind === "agentNew"),
    run: ({ app }) => app.ui.enterInsert(),
  },
  {
    id: "config:rename",
    keys: ["i"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.renameTheme",
    hint: { group: "item" },
    fixed: true,
    when: onRow(isCustomTheme),
    run: ({ app }) => app.ui.enterInsert(),
  },
  {
    id: "config:duplicate",
    keys: ["y"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.copyTheme",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "theme"),
    run: ({ app, pane }) => {
      const row = rowOf(pane);
      if (row?.kind !== "theme") return;
      const name = app.config.duplicateTheme(row.name);
      if (name) app.ui.selectRow(pane.id, themeRowId(name));
    },
  },
  {
    id: "config:delete",
    keys: ["d d"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.deleteTheme",
    hint: { group: "item" },
    fixed: true,
    when: onRow(isCustomTheme),
    run: ({ app, pane }) => {
      const row = rowOf(pane);
      if (row?.kind !== "theme") return;
      app.config.deleteTheme(row.name);
      app.ui.selectRow(pane.id, themeRowId(app.config.get().theme));
    },
  },
  {
    id: "config:revoke",
    keys: ["d d"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.revokeAgent",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "agent"),
    run: ({ app, pane }) => {
      const row = rowOf(pane);
      if (row?.kind !== "agent") return;
      void app.config.removeAgent(row.guid);
      app.ui.selectRow(pane.id, AGENT_NEW_ROW_ID);
    },
  },
  {
    id: "config:copyToken",
    keys: ["y"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.copyToken",
    hint: { group: "item" },
    fixed: true,
    when: ({ pane }) => {
      const row = rowOf(pane);
      return row?.kind === "agent" && useAgentsStore.getState().revealed?.guid === row.guid;
    },
    run: ({ pane }) => {
      const row = rowOf(pane);
      const revealed = useAgentsStore.getState().revealed;
      if (row?.kind === "agent" && revealed?.guid === row.guid) {
        void copyText(revealed.token);
      }
    },
  },
  {
    id: "config:reset",
    keys: ["r"],
    modes: ["normal"],
    scope: "settings",
    description: "keymap.reset",
    hint: { group: "item" },
    fixed: true,
    when: onRow((row) => row.kind === "key"),
    run: ({ app, pane }) => {
      const row = rowOf(pane);
      if (row?.kind === "key") app.config.resetKeys(row.bindingId);
    },
  },
];
