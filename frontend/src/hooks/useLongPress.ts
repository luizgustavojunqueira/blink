import { useMemo, useRef, type MouseEvent, type PointerEvent } from "react";
import { isTouch } from "../lib/touch";
import { useUiStore } from "../stores/ui";

const PRESS_MS = 450;
const MOVE_TOLERANCE = 10;

export function useLongPressMark(paneId: string) {
  const press = useRef<{ timer: ReturnType<typeof setTimeout>; x: number; y: number } | null>(null);
  const swallowClick = useRef(false);

  return useMemo(() => {
    const cancel = () => {
      if (press.current) clearTimeout(press.current.timer);
      press.current = null;
    };

    return {
      onPointerDown: (e: PointerEvent) => {
        cancel();
        swallowClick.current = false;
        if (!isTouch() || !e.isPrimary || !(e.target instanceof Element)) return;

        const guid = e.target.closest<HTMLElement>("[data-item-guid]")?.dataset.itemGuid;
        if (!guid) return;

        const timer = setTimeout(() => {
          press.current = null;
          swallowClick.current = true;
          useUiStore.getState().toggleMarked(paneId, guid);
        }, PRESS_MS);
        press.current = { timer, x: e.clientX, y: e.clientY };
      },
      onPointerMove: (e: PointerEvent) => {
        if (!press.current) return;
        if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > MOVE_TOLERANCE) cancel();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: MouseEvent) => {
        if (isTouch()) e.preventDefault();
      },
      onClickCapture: (e: MouseEvent) => {
        if (!swallowClick.current) return;
        swallowClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  }, [paneId]);
}
