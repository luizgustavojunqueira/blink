import { useLayoutEffect, useRef, type RefObject } from "react";
import { isTouch } from "../lib/touch";

const SLIDE_MS = 140;

export function useMarkingSlide(ref: RefObject<HTMLElement | null>, marking: boolean) {
  const last = useRef(marking);

  useLayoutEffect(() => {
    if (last.current === marking) return;
    last.current = marking;
    if (!isTouch() || document.documentElement.dataset.motion === "off") return;

    ref.current?.animate(
      [{ transform: `translateX(${marking ? "-2rem" : "2rem"})` }, { transform: "none" }],
      { duration: SLIDE_MS, easing: "ease-out" },
    );
  }, [ref, marking]);
}
