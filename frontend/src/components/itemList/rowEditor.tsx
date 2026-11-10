import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTagAutocomplete } from "../../hooks/useTagAutocomplete";
import { getAppContext } from "../../lib/appContext";
import { formatDue } from "../../lib/dates/due";
import { t } from "../../lib/i18n";
import { TAG_MODIFIER } from "../../lib/modifiers/delimiters";
import type { RowDraft, RowField } from "../../lib/pane/types";
import { saveRowEdit } from "../../lib/rowEdit";
import { tokenizeTags } from "../../lib/tags/tokenizeTags";
import { useUiStore } from "../../stores/ui";
import type { ItemType } from "../../types/backend";
import { priorityColor, priorityMapper, statusColor, statusMapper } from "../../utils/status";
import Helper from "../prompt/helper";
import TextField from "../textField/textField";

const EDITOR_SELECTOR = "[data-row-editor]";
const MAX_TAG_OPTIONS = 6;
const TAG_MENU_WIDTH = 280;
const TAG_MENU_SPACE = 340;

const setDraft = (value: string) => useUiStore.getState().setRowDraft(value);

interface ICell {
  field: RowField;
  active: boolean;
  invalid: boolean;
  className: string;
  children: ReactNode;
}

function Cell({ field, active, invalid, className, children }: ICell) {
  return (
    <div
      data-row-field={field}
      data-active={active || undefined}
      className={`${className} rounded-sm outline-offset-2 ${
        invalid ? "outline outline-danger" : active ? "outline outline-accent" : "cursor-text"
      }`}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().setRowField(field);
      }}
    >
      {children}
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

  const box = menu.isOpen ? inputRef.current?.getBoundingClientRect() : undefined;
  const above = !!box && box.bottom + TAG_MENU_SPACE > window.innerHeight && box.top > TAG_MENU_SPACE;

  return (
    <TextField
      ref={inputRef}
      singleLine
      editing
      textSize="text-base"
      value={value}
      onChange={(next) => {
        setDraft(next);
        menu.update();
      }}
      onKeyDown={onKeyDown}
      tokenize={tokenizeTags}
      placeholder={t("tags")}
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
      textSize="text-base"
      value={value}
      onChange={setDraft}
      placeholder={t("today, fri, +3, 26/11")}
    />
  );
}

interface IRowEditor {
  type: ItemType;
}

export default function RowEditor({ type }: IRowEditor) {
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

  const { field, invalid } = edit;
  const draft: RowDraft = edit.draft;
  const cell = (name: RowField) => ({ field: name, active: field === name, invalid: invalid === name });

  return (
    <div
      data-row-editor
      className="flex min-w-0 flex-1 flex-row items-center gap-3"
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Cell {...cell("status")} className={`w-20 shrink-0 text-sm ${statusColor[draft.status] ?? "text-fg-dim"}`}>
        {statusMapper[draft.status]}
      </Cell>

      <Cell {...cell("priority")} className={`w-16 shrink-0 text-sm ${priorityColor[draft.priority] ?? "text-fg-dim"}`}>
        {priorityMapper[draft.priority]}
      </Cell>

      <Cell {...cell("title")} className="flex min-w-0 flex-3 flex-row">
        {type === "GROUP" && <span className="mr-1 text-group">▸</span>}
        {field === "title" ? (
          <TextField
            singleLine
            editing
            textSize="text-base"
            wrapperClassName="min-w-0"
            value={draft.title}
            onChange={setDraft}
            placeholder={t("title")}
          />
        ) : (
          <span className="truncate">{draft.title || <span className="text-fg-muted">{t("title")}</span>}</span>
        )}
      </Cell>

      <Cell {...cell("tags")} className="min-w-0 flex-1">
        {field === "tags" ? (
          <TagsInput value={draft.tags} />
        ) : (
          <span className="block truncate text-sm text-tag">
            {draft.tags || <span className="text-fg-muted">{t("tags")}</span>}
          </span>
        )}
      </Cell>

      <Cell {...cell("due_date")} className={`shrink-0 ${field === "due_date" ? "w-56" : "w-16 whitespace-nowrap text-right text-sm text-fg-dim"}`}>
        {field === "due_date" ? (
          <DueInput value={draft.due_date} />
        ) : (
          formatDue(draft.due_date) || <span className="text-fg-muted">{t("due")}</span>
        )}
      </Cell>
    </div>
  );
}
