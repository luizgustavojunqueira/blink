import { Archived, Canceled, Done, InProgress, ToDo } from "../../types/backend";

export const STATUS_KEYS = {
  [ToDo]: "1",
  [InProgress]: "2",
  [Done]: "3",
  [Canceled]: "4",
  [Archived]: "5",
};
