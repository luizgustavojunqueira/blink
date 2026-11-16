import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTagAutocomplete } from "../../hooks/useTagAutocomplete";
import { getAppContext } from "../../lib/appContext";
import { formatDue, parseDue } from "../../lib/dates/due";
import { t } from "../../lib/i18n";
import { TAG_MODIFIER } from "../../lib/modifiers/delimiters";
import type { RowField } from "../../lib/pane/types";
import { saveRowEdit } from "../../lib/rowEdit";
import { parseTagText } from "../../lib/tags/tagText";
import { tokenizeTags } from "../../lib/tags/tokenizeTags";
import { useUiStore } from "../../stores/ui";
import type { GetItemResponse, ItemPriority, ItemStatus } from "../../types/backend";
import { priorityColor, priorityMapper, statusColor, statusMapper } from "../../utils/status";
import Helper from "../prompt/helper";
import TextField from "../textField/textField";
import { DUE_CELL, NO_DUE_SPACE, TAGS_CELL, dueClass, isDoneStatus, tagsAndDescription } from "./rowCells";

const EDITOR_SELECTOR = "[data-row-editor]";
const MAX_TAG_OPTIONS = 6;
const TAG_MENU_WIDTH = 280;
const TAG_MENU_SPACE = 340;

const setDraft = (value: string) => useUiStore.getState().setRowDraft(value);

const SMALL_TEXT = "text-sm leading-5";

interface ICell {
  field: RowField;
  active: boolean;
  invalid: boolean;
  className: string;
  input?: ReactNode;
  inputClassName?: string;
  children: ReactNode;
}

function Cell({ field, active, invalid, className, input, inputClassName = "", children }: ICell) {
  const typing = active && !!input;
  const outline = invalid ? "outline outline-danger" : active ? "outline outline-accent" : "";

  return (
    <div
      data-row-field={field}
      data-active={active || undefined}
      className={`relative ${className} rounded-sm outline-offset-2 ${typing ? "h-6" : outline || "cursor-text"}`}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().setRowField(field);
      }}
    >
      {typing ? (
        <div
          className={`absolute inset-y-0 z-10 flex min-w-full items-center rounded-sm bg-bg-lighter outline-offset-2 ${outline} ${inputClassName}`}
        >
          {input}
        </div>
      ) : (
        children
      )}
    </div>
  );
}

function TagsInput({ value }: { value: string }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const menu = useTagAutocomplete(inputRef, setDraft, MAX_TAG_OPTIONS);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") return;
    const picked = menu.options[menu.selectedIndex]?.value;
    if (e.key === "Enter" && value.split(/\s+/).includes(`${TAG_MODIFIER}${picked}`)) return;
    if (menu.onKeyDown(e)) e.stopPropagation();
  };

  const [box, setBox] = useState<DOMRect | undefined>();
  useLayoutEffect(() => {
    setBox(menu.isOpen ? inputRef.current?.getBoundingClientRect() : undefined);
  }, [menu.isOpen]);
  const above = !!box && box.bottom + TAG_MENU_SPACE > window.innerHeight && box.top > TAG_MENU_SPACE;

  return (
    <TextField
      ref={inputRef}
      singleLine
      editing
      textSize={SMALL_TEXT}
      value={value}
      onChange={(next) => {
        setDraft(next);
        menu.update();
      }}
      onKeyDown={onKeyDown}
      tokenize={tokenizeTags}
      placeholder={t("field.tags")}
    >
      {box &&
        createPortal(
          <div
            data-row-editor
            className="fixed z-50"
            style={{
              top: above ? box.top : box.bottom,
              left: Math.max(8, Math.min(box.left, window.innerWidth - TAG_MENU_WIDTH - 8)),
              width: TAG_MENU_WIDTH,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <Helper {...menu} above={above} />
          </div>,
          document.body,
        )}
    </TextField>
  );
}

function DueInput({ value }: { value: string }) {
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    inputRef.current?.select();
  }, []);

  return (
    <TextField
      ref={inputRef}
      singleLine
      editing
      textSize={SMALL_TEXT}
      value={value}
      onChange={setDraft}
      placeholder={t("due.placeholder")}
    />
  );
}

interface IRowEditor {
  item: GetItemResponse;
}

export default function RowEditor({ item }: IRowEditor) {
  const edit = useUiStore((s) => s.rowEdit);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Element && e.target.closest(EDITOR_SELECTOR)) return;
      saveRowEdit(getAppContext(), { dropInvalid: true });
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  if (!edit) return null;

  const { field, invalid, draft } = edit;
  const cell = (name: RowField) => ({ field: name, active: field === name, invalid: invalid === name });
  const isDone = isDoneStatus(draft.status);
  const due = parseDue(draft.due_date) ?? draft.due_date;

  return (
    <div
      data-row-editor
      className="relative flex min-w-0 flex-1 flex-row items-center gap-3"
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Cell {...cell("status")} className={`w-20 shrink-0 text-sm ${statusColor[draft.status as ItemStatus] ?? "text-fg-dim"}`}>
        {statusMapper[draft.status as ItemStatus]}
      </Cell>

      <Cell {...cell("priority")} className={`w-16 shrink-0 text-sm ${priorityColor[draft.priority as ItemPriority] ?? "text-fg-dim"}`}>
        {priorityMapper[draft.priority as ItemPriority]}
      </Cell>

      <Cell
        {...cell("title")}
        className="min-w-0 flex-3"
        inputClassName="left-0 w-52"
        input={
          <>
            {item.type === "GROUP" && <span className="mr-1 text-group">▸</span>}
            <TextField
              singleLine
              editing
              textSize="text-base"
              wrapperClassName="min-w-0"
              value={draft.title}
              onChange={setDraft}
              placeholder={t("field.title")}
            />
          </>
        }
      >
        <span className={`block truncate ${isDone ? "text-fg-muted line-through" : "text-fg"}`}>
          {item.type === "GROUP" && <span className="mr-1 text-group">▸</span>}
          {draft.title || <span className="text-fg-muted">{t("field.title")}</span>}
        </span>
      </Cell>

      <Cell
        {...cell("tags")}
        className={`${TAGS_CELL} ${item.due_date ? "" : NO_DUE_SPACE}`}
        inputClassName="right-0 w-52"
        input={<TagsInput value={draft.tags} />}
      >
        <div className="flex min-w-0 flex-1 flex-row gap-[1ch] truncate text-sm">
          {tagsAndDescription(parseTagText(draft.tags), item.description)}
          {draft.tags.trim() === "" && !item.description && <span className="text-fg-muted">{t("field.tags")}</span>}
        </div>
      </Cell>

      <div className={item.due_date ? "shrink-0" : "absolute right-0"}>
        <Cell
          {...cell("due_date")}
          className={`${DUE_CELL} ${dueClass(due, isDone)}`}
          inputClassName="right-0 w-52"
          input={<DueInput value={draft.due_date} />}
        >
          {due ? (
            <span className={item.due_date ? "" : "bg-bg-lighter"}>{formatDue(due)}</span>
          ) : (
            <span className="hidden text-fg-muted @3xl:inline">{t("field.due")}</span>
          )}
        </Cell>
      </div>
    </div>
  );
}
