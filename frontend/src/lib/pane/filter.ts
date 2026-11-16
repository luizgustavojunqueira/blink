import type { ListPane } from "./types";

export const hasUserFilter = (pane: ListPane) =>
  Object.entries(pane.filter).some(([key, value]) => key !== "parent_id" && value !== undefined);
