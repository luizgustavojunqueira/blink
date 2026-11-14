import { useItem } from "../../hooks/useItems";
import type { PaneType } from "../../lib/pane/types";
import { t } from "../../lib/i18n";

interface IBreadcrumbItem {
  type: PaneType;
  guid: string | null;
  isLast: boolean;
}

export default function BreadcrumbItem({ type, guid, isLast }: IBreadcrumbItem) {
  const item = useItem(guid ?? "");

  const isItem = type === "list" || type === "detail";
  const label = isItem
    ? (item?.title ?? (type === "list" && !guid ? t("list.home") : "..."))
    : t(`pane.${type}`);

  return (
    <span title={label} className={`truncate max-w-40 ${isItem ? "" : "capitalize"} ${isLast ? "text-fg font-medium" : ""}`}>
      {label}
    </span>
  );
}
