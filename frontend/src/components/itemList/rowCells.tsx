import { daysUntil } from "../../lib/dates/due";

export const DUE_CELL = "flex w-16 shrink-0 justify-end text-sm whitespace-nowrap @3xl:w-20";

export const TAGS_CELL = "flex min-w-0 flex-1 flex-row";

export const NO_DUE_SPACE = "@3xl:mr-23";

export const dueClass = (due: string, isDone: boolean) => {
  if (isDone) return "text-fg-muted";
  const days = daysUntil(due) ?? 0;
  if (days < 0) return "text-urgent";
  if (days === 0) return "text-high";
  return "text-fg-dim";
};

export const isDoneStatus = (status: string) => status === "DONE" || status === "CANCELED";

export const tagsAndDescription = (tags: string[] | undefined, description?: string | null) => (
  <>
    {tags?.map((tag, index) => (
      <span key={`${tag}-${index}`} className="text-tag align-left">
        #{tag}
      </span>
    ))}

    {description && (
      <span
        className={`hidden truncate text-xs text-fg-muted sm:block ${tags && tags.length > 0 ? "ml-2.5" : ""}`}
      >
        {description}
      </span>
    )}
  </>
);
