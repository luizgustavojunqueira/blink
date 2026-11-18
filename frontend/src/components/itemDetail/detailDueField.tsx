import { memo } from "react";
import TextField from "../textField/textField";
import DetailFieldRow from "./detailFieldRow";
import { useDetailField } from "../../hooks/useDetailField";
import { describeDue, formatDateInput, parseDue } from "../../lib/dates/due";
import { t } from "../../lib/i18n";

interface IDetailDueField {
  paneId: string;
  itemGuid: string;
  value: string;
}

const parseDraft = (draft: string) => (draft.trim() === "" ? "" : parseDue(draft));

function DetailDueFieldComponent({ paneId, itemGuid, value: saved }: IDetailDueField) {
  const value = formatDateInput(saved);
  const { draft, setDraft, editing, commit, requestEdit, onKeyDown } = useDetailField({
    paneId,
    itemGuid,
    field: "due_date",
    value,
    parse: parseDraft,
  });

  const typed = editing ? draft.trim() : value;
  const parsed = typed === "" ? "" : parseDue(typed);
  const note =
    parsed === null
      ? { text: t("due.unrecognized"), className: "text-danger" }
      : { text: parsed === "" ? (editing ? t("due.none") : "") : describeDue(parsed), className: "text-fg-muted" };

  return (
    <DetailFieldRow paneId={paneId} itemGuid={itemGuid} field="due_date" dirty={draft !== value}>
      <div className="flex w-full flex-col gap-1">
        <TextField
          singleLine
          value={draft}
          onChange={setDraft}
          editing={editing}
          onRequestEdit={requestEdit}
          onKeyDown={onKeyDown}
          onBlur={commit}
          placeholder={t("due.placeholder")}
        />
        {note.text && <span className={`text-xs ${note.className}`}>{note.text}</span>}
      </div>
    </DetailFieldRow>
  );
}

const DetailDueField = memo(DetailDueFieldComponent);
export default DetailDueField;
