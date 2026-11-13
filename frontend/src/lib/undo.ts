import { create } from "zustand";

export const useUndoStore = create<{ removals: number }>(() => ({ removals: 0 }));
