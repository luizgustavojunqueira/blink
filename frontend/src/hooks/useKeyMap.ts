import { useEffect, useRef } from "react";
import type { AppContext } from "../lib/types";
import type { KeyContext, KeyQueryContext } from "../lib/keymap/types";
import { useUiStore } from "../stores/ui";
import { isPrefix, resolve } from "../lib/keymap/registry";
import { isTextEntry, isTouch } from "../lib/touch";
import { queryContext } from "../lib/keymap/context";

export const KEY_SEQUENCE_TIMEOUT_MS = 600;

export function useKeyMap(app: AppContext) {
  const appRef = useRef(app);
  appRef.current = app;

  useEffect(() => {
    let expire: ReturnType<typeof setTimeout> | undefined;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      const state = useUiStore.getState();
      if (state.mode !== "insert" && isTextEntry(e.target) && isTouch()) return;

      const pane = state.panes.find((p) => p.id === state.activePaneId);
      if (!pane) return;

      const ctxQuery: KeyQueryContext = queryContext(state, pane);

      const key = eventToKey(e);
      if (!key) return;

      const pending = state.currentKeySeq;
      if (pending !== "") {
        clearTimeout(expire);
        state.setCurrentKeySeq("");
      }

      const attempts = pending ? [`${pending} ${key}`, key] : [key];

      for (const seq of attempts) {
        const binding = resolve(seq, ctxQuery);

        if (binding) {
          const ctxRun: KeyContext = {
            app: { ...appRef.current, ui: state },
            pane,
            itemType: ctxQuery.itemType,
          };
          if (binding.run(ctxRun, key) === false) return;
          e.preventDefault();
          return;
        }

        if (isPrefix(seq, ctxQuery)) {
          state.setCurrentKeySeq(seq);
          clearTimeout(expire);
          expire = setTimeout(() => {
            if (useUiStore.getState().currentKeySeq === seq) useUiStore.getState().setCurrentKeySeq("");
          }, KEY_SEQUENCE_TIMEOUT_MS);
          e.preventDefault();
          return;
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(expire);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);
}

const DEAD_KEYS: Record<string, string> = {
  "Quote+shift": "^",
  Quote: "~",
  "Digit6+shift": "^",
  Backquote: "^",
};

export function eventToKey(e: KeyboardEvent): string {
  if (["Control", "Alt", "Meta", "Shift"].includes(e.key)) {
    return "";
  }
  if (e.key === "Dead") {
    return e.ctrlKey || e.altKey || e.metaKey ? "" : (DEAD_KEYS[e.shiftKey ? `${e.code}+shift` : e.code] ?? "");
  }
  const parts: string[] = [];
  if (e.ctrlKey) parts.push("ctrl");
  if (e.altKey) parts.push("alt");
  if (e.metaKey) parts.push("meta");
  if (e.shiftKey && e.key.length > 1) parts.push("shift");

  if (e.key === " ") {
    parts.push("space");
  } else {
    parts.push(e.key.length === 1 ? e.key : e.key.toLowerCase());
  }

  return parts.join("+");
}
