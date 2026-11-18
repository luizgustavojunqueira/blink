import { usePaneValue, type PaneSelector } from "../../hooks/usePane";
import { t } from "../../lib/i18n";

const selectCount: PaneSelector<number> = (pane) => (pane?.type === "list" ? pane.renderedGuids.length : 0);

export default function ItemCount({ paneId }: { paneId: string }) {
  const count = usePaneValue(paneId, selectCount);
  if (count === 0) return null;

  return (
    <span className="shrink-0 text-xs text-fg-muted">
      {count === 1 ? t("list.countOne") : t("list.count", { count })}
    </span>
  );
}
