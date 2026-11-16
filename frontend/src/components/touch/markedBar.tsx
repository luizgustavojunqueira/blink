import { useState } from "react";
import { t } from "../../lib/i18n";
import { clearMarks } from "../../lib/marks";
import { deleteMarked, setMarkedStatus, startPrompt } from "../../lib/touchActions";
import { Archived, Canceled, Done, InProgress, ToDo, type ItemStatus } from "../../types/backend";
import { statusColor, statusMapper } from "../../utils/status";
import BarButton from "./barButton";

const STATUSES: ItemStatus[] = [ToDo, InProgress, Done, Canceled, Archived];

export default function MarkedBar({ count }: { count: number }) {
  const [pickingStatus, setPickingStatus] = useState(false);

  if (pickingStatus) {
    return (
      <>
        <BarButton label={t("touch.back")} onTap={() => setPickingStatus(false)}>
          ‹
        </BarButton>
        {STATUSES.map((status) => (
          <BarButton
            key={status}
            label={statusMapper[status]}
            tone={statusColor[status]}
            onTap={() => setMarkedStatus(status)}
          >
            {statusMapper[status]}
          </BarButton>
        ))}
      </>
    );
  }

  return (
    <>
      <BarButton label={t("touch.cancel")} tone="text-accent" onTap={clearMarks}>
        × {count}
      </BarButton>
      <BarButton label={t("field.status")} onTap={() => setPickingStatus(true)}>
        {t("field.status")}
      </BarButton>
      <BarButton label={t("touch.move")} onTap={() => startPrompt(":move ")}>
        {t("touch.move")}
      </BarButton>
      <BarButton label={t("touch.delete")} tone="text-danger" onTap={deleteMarked}>
        {t("touch.delete")}
      </BarButton>
      <BarButton label={t("touch.commands")} onTap={() => startPrompt(":")}>
        :
      </BarButton>
    </>
  );
}
