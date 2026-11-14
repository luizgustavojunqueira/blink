import type { KeyBinding } from "../types";

export const prefixKeyBindings: KeyBinding[] = [
  {
    id: "insertMode",
    keys: ["i"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.insert",
    when: () => true,
    run: ({ app }) => app.ui.enterInsert(),
  },
  {
    id: "insertSearch",
    keys: ["/"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.filter",
    when: () => true,
    run: ({ app }) => {
      app.ui.setPrompt("");
      app.ui.enterInsert();
    },
  },
  {
    id: "insertPrefix",
    keys: ["#", "!", "@", ":", "^"],
    modes: ["normal"],
    scope: "list",
    description: "keymap.insertPrefix",
    fixed: true,
    when: () => true,
    run: ({ app }, key) => app.ui.enterInsert(key),
  },
];
