import { useToastStore } from "../../lib/toast";

export default function Toast() {
  const id = useToastStore((s) => s.id);
  const text = useToastStore((s) => s.text);
  if (!text) return null;

  return (
    <div
      key={id}
      role="status"
      className="animate-fade-in pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 border border-bg-lighter bg-bg-soft px-4 py-2 text-sm text-fg pointer-coarse:bottom-20"
    >
      {text}
    </div>
  );
}
