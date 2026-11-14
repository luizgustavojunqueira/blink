import { themeRowId } from "../../config/rowId";
import type { CommandDefinition } from "../types";

export const configCommand: CommandDefinition = {
  id: "settings",
  displayName: "settings",
  description: "command.settings",
  execute: ({ app }) => {
    app.ui.setPrompt("");
    app.ui.openConfig(themeRowId(app.config.get().theme));
  },
};
