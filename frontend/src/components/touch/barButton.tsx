import type { ReactNode } from "react";

interface IBarButton {
  label: string;
  onTap: () => void;
  tone?: string;
  children: ReactNode;
}

export default function BarButton({ label, onTap, tone = "text-fg-dim", children }: IBarButton) {
  return (
    <button
      type="button"
      aria-label={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onTap}
      className={`flex h-12 min-w-10 flex-auto items-center justify-center whitespace-nowrap px-2 text-sm select-none active:bg-bg-lighter ${tone}`}
    >
      {children}
    </button>
  );
}
