import { memo } from "react";
import TextField from "../textField/textField";
import DetailFieldRow from "./detailFieldRow";
import { useDetailField } from "../../hooks/useDetailField";
import { useTouch } from "../../hooks/useTouch";
import type { DetailField } from "../../lib/pane/types";

interface IDetailTextField {
  paneId: string;
  itemGuid: string;
  field: DetailField;
  value: string;
  singleLine?: boolean;
  rejectEmpty?: boolean;
  allowNewline?: boolean;
}

function DetailTextFieldComponent({
  paneId,
  itemGuid,
  field,
  value,
  singleLine,
  rejectEmpty,
  allowNewline,
}: IDetailTextField) {
  const { draft, setDraft, editing, commit, requestEdit, onKeyDown } =
    useDetailField({
      paneId,
      itemGuid,
      field,
      value,
      rejectEmpty,
      allowNewline,
    });

  const touch = useTouch();

  return (
    <DetailFieldRow paneId={paneId} itemGuid={itemGuid} field={field} dirty={draft !== value}>
      <TextField
        singleLine={singleLine && !touch}
        value={draft}
        onChange={(next) => setDraft(singleLine ? next.replace(/\n/g, " ") : next)}
        editing={editing}
        onRequestEdit={requestEdit}
        onKeyDown={onKeyDown}
        onBlur={commit}
        enterKeyHint={allowNewline ? "enter" : "done"}
      />
    </DetailFieldRow>
  );
}

const DetailTextField = memo(DetailTextFieldComponent);
export default DetailTextField;
