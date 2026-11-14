import type { CommandDefinition } from "../types";

export const profileCommand: CommandDefinition = {
  id: "profile",
  displayName: "profile",
  description: "command.profile",
  execute: ({ app }) => {
    app.ui.setPrompt("");
    app.ui.openProfile();
  },
};
