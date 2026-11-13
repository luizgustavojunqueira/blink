import { useState } from "react";
import { t } from "../../lib/i18n";
import { clearMarks } from "../../lib/marks";
import { deleteMarked, setMarkedStatus, startPrompt } from "../../lib/touchActions";
import { Archived, Canceled, Done, InProgress, ToDo } from "../../types/backend";
import { statusColor, statusMapper } from "../../utils/status";
import BarButton from "./barButton";

const STATUSES = [ToDo, InProgress, Done, Canceled, Archived];

export default function MarkedBar({ count }: { count: number }) {
  const [pickingStatus, setPickingStatus] = useState(false);

  if (pickingStatus) {
    return (
      <>
        <BarButton label={t("back")} onTap={() => setPickingStatus(false)}>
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
      <BarButton label={t("cancel")} tone="text-accent" onTap={clearMarks}>
        × {count}
      </BarButton>
      <BarButton label={t("status")} onTap={() => setPickingStatus(true)}>
        {t("status")}
      </BarButton>
      <BarButton label={t("move")} onTap={() => startPrompt(":move ")}>
        {t("move")}
      </BarButton>
      <BarButton label={t("delete")} tone="text-danger" onTap={deleteMarked}>
        {t("delete")}
      </BarButton>
      <BarButton label={t("commands")} onTap={() => startPrompt(":")}>
        :
      </BarButton>
    </>
  );
}
