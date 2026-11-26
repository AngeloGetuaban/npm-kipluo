// Part of @kipluo/core (MIT). Mirrored from Kipluo's main repository: see README.md#contributing.
import { useEffect, useRef, type RefObject } from "react";

/**
 * Stops the page from scrolling while a touch gesture belongs to a component.
 *
 * `touch-action: pan-y` alone is not enough: iOS Safari only partly honours it, so a horizontal
 * swipe can start a page scroll, which fires `pointercancel` and kills the gesture. Carousel
 * libraries solve this the same way: a non-passive `touchmove` listener that calls
 * preventDefault() for moves in the gesture's direction only, decided from the very first move
 * (before any scroll starts). Moves in the other direction are left alone so the page still scrolls.
 *
 * - "x":    claim horizontal moves (swipe rows, carousels, card stacks)
 * - "down": claim downward moves while `canPullDown()` is true (pull to refresh at the top)
 */
export function useTouchGuard(
  ref: RefObject<HTMLElement | null>,
  axis: "x" | "down",
  canPullDown?: () => boolean,
) {
  const canPullRef = useRef(canPullDown);
  canPullRef.current = canPullDown;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let start: { x: number; y: number } | null = null;
    let claimed: boolean | null = null; // decided once per touch

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        start = null;
        return;
      }
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      claimed = null;
    };

    const onMove = (e: TouchEvent) => {
      if (!start || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (claimed === null) {
        if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return; // too small to tell yet
        claimed =
          axis === "x"
            ? Math.abs(dx) > Math.abs(dy)
            : dy > 0 && Math.abs(dy) > Math.abs(dx) && (canPullRef.current?.() ?? true);
      }
      if (claimed && e.cancelable) e.preventDefault();
    };

    const onEnd = () => {
      start = null;
      claimed = null;
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [ref, axis]);
}
