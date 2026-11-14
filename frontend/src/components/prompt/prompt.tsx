import { useUiStore } from "../../stores/ui";
import { memo, useEffect, useRef, type KeyboardEvent, useCallback } from "react";
import { parse } from "../../lib/parser";
import { execute } from "../../lib/executor";
import TextField from "../textField/textField";
import Helper from "./helper";
import { usePromptHelper } from "../../hooks/promptHelper/usePromptHelper";
import type { ExecuteResult } from "../../lib/commands/types";
import { getAppContext } from "../../lib/appContext";
import { paneEditing, usePaneValue, type PaneSelector } from "../../hooks/usePane";
import { tokenizePrompt } from "./promptTokenize";
import { useLiveFilter } from "../../hooks/useLiveFilter";
import { t } from "../../lib/i18n";
import { isTouch } from "../../lib/touch";

const selectPrompt: PaneSelector<string> = (pane) => (pane?.type === "list" ? pane.prompt : "");

interface IPrompt {
  paneId: string;
}

function PromptComponent({ paneId }: IPrompt) {
  const app = getAppContext();
  const message = useUiStore((s) => (s.notice?.paneId === paneId ? s.notice.text : ""));
  const setMessage = useCallback(
    (text: string) => useUiStore.getState().notify(paneId, text),
    [paneId],
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const prompt = usePaneValue(paneId, selectPrompt);
  const editing = usePaneValue(paneId, paneEditing);

  const liveFilter = useLiveFilter(paneId);

  const helper = usePromptHelper(inputRef, (newPrompt: string) => {
    app.ui.setPrompt(newPrompt);
    liveFilter.schedule(newPrompt);
  });

  const { update: helperUpdate } = helper;

  useEffect(() => {
    if (editing) helperUpdate();
  }, [editing, helperUpdate]);

  const handleKeyDown = async (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (helper.onKeyDown(e)) {
      e.stopPropagation();
      return;
    }

    if (e.key !== "Enter") return;

    e.stopPropagation();

    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const el = e.currentTarget;
      const pos = el.selectionStart ?? prompt.length;
      app.ui.setPrompt(`${prompt.slice(0, pos)}\n${prompt.slice(pos)}`);
      requestAnimationFrame(() => el.setSelectionRange(pos + 1, pos + 1));
      return;
    }

    e.preventDefault();
    liveFilter.cancel();

    const command = parse(prompt.replace(/\n/g, " "));

    let result: ExecuteResult | void;

    try {
      result = await execute(command, app);
    } catch (err) {
      result = {
        message: err instanceof Error ? err.message : t("prompt.failed"),
      };
    }

    if (result?.shouldClearPrompt) {
      app.ui.setPrompt("");
    }
    setMessage(result?.message ?? "");

    if (useUiStore.getState().mode === "insert") app.ui.escape();
  };

  return (
    <div className="w-full px-5 py-4 pointer-coarse:px-4 pointer-coarse:py-3 border-b border-border bg-bg-soft flex items-start gap-3">
      <span className="text-accent select-none text-lg leading-normal">❯</span>
      <TextField
        ref={inputRef}
        value={prompt}
        onChange={(value) => {
          app.ui.setPrompt(value);
          setMessage("");
          helper.update();
          liveFilter.schedule(value, inputRef.current?.selectionStart ?? value.length);
        }}
        editing={editing}
        onRequestEdit={() => {
          app.ui.selectPane(paneId, "insert");
        }}

        onKeyDown={handleKeyDown}
        tokenize={tokenizePrompt}
        enterKeyHint="go"
        placeholder={isTouch() ? t("prompt.placeholderTouch") : t("prompt.placeholder")}
        testId="prompt"
        wrapperClassName="flex-1 min-w-0"
      >
        <Helper {...helper} isOpen={helper.isOpen && editing} />
      </TextField>
      {message && <span className="truncate">{message}</span>}
    </div>
  );
}

const Prompt = memo(PromptComponent);
export default Prompt;
