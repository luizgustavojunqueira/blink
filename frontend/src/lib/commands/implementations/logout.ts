import { useAuthStore } from "../../auth/store";
import type { CommandDefinition } from "../types";

export const logoutCommand: CommandDefinition = {
  id: "logout",
  displayName: "logout",
  description: "command.logout",
  execute: async ({ app }) => {
    app.ui.setPrompt("");
    await useAuthStore.getState().logout();
  },
};
