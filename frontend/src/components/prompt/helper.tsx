import { useRef } from "react";
import { useResizeAnimation } from "../../hooks/useResizeAnimation";
import type { PromptHelper } from "../../hooks/promptHelper/usePromptHelper";
import { t } from "../../lib/i18n";

interface IHelper extends PromptHelper {
  above?: boolean;
}

export default function Helper({
  options,
  selectedIndex,
  onSelect,
  setSelectedIndex,
  isOpen,
  above = false,
}: IHelper) {
  const ref = useRef<HTMLDivElement>(null);
  useResizeAnimation(ref, [options, isOpen]);
  if (!isOpen) return;
  return (
    <div
      ref={ref}
      onMouseDown={(e) => e.preventDefault()}
      className={`absolute ${above ? "bottom-full mb-2" : "top-full mt-2"} z-50 w-[99%] bg-bg border border-border flex flex-col gap-1 pointer-coarse:gap-0 shadow-lg animate-helper-in pointer-coarse:max-h-[calc(var(--app-h,100dvh)/2)] pointer-coarse:overflow-y-auto`}>
      {options.map((opt, idx) => (
        <div
          key={opt.value}
          className={`${idx !== options.length - 1 ? "border-b" : ""} ${
            selectedIndex === idx ? "bg-bg-lighter" : ""
          } border-fg-muted pointer-coarse:border-border px-5 py-3 pointer-coarse:px-3 pointer-coarse:items-baseline pointer-coarse:text-sm flex shrink-0 gap-4 flex-row justify-between w-full cursor-pointer`}
          onMouseEnter={() => setSelectedIndex(idx)}
          onClick={() => onSelect(idx)}
        >
          <span className="pointer-coarse:shrink-0">{opt.name}</span>
          <span className="text-fg-muted pointer-coarse:min-w-0 pointer-coarse:truncate pointer-coarse:text-xs">{t(opt.description)}</span>
        </div>
      ))}
    </div>
  );
}
