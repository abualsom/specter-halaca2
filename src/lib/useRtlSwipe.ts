import { useEffect, useRef } from 'react';

interface UseRtlSwipeOptions {
  onNext?: () => void;
  onPrev?: () => void;
  enabled?: boolean;
  threshold?: number;
}

const INTERACTIVE_SELECTOR =
  'input, textarea, select, button, a, label, table, [data-no-swipe], [contenteditable="true"]';

function isInsideHorizontalScrollable(el: HTMLElement | null, stopAt: HTMLElement | null): boolean {
  let curr = el;
  while (curr && curr !== stopAt) {
    if (curr.scrollWidth > curr.clientWidth + 2) {
      const style = window.getComputedStyle(curr);
      if (style.overflowX === 'auto' || style.overflowX === 'scroll') {
        return true;
      }
    }
    curr = curr.parentElement;
  }
  return false;
}

/**
 * RTL-aware horizontal swipe hook for phone & tablet navigation.
 * In RTL reading order (tabs laid out right-to-left):
 * - Swiping finger RIGHT (dx > 0) moves to the NEXT tab.
 * - Swiping finger LEFT (dx < 0) moves to the PREVIOUS tab.
 * Uses passive listeners so vertical scrolling is never blocked.
 */
export function useRtlSwipe<T extends HTMLElement = HTMLElement>({
  onNext,
  onPrev,
  enabled = true,
  threshold = 65,
}: UseRtlSwipeOptions) {
  const ref = useRef<T | null>(null);
  const onNextRef = useRef(onNext);
  const onPrevRef = useRef(onPrev);

  useEffect(() => {
    onNextRef.current = onNext;
    onPrevRef.current = onPrev;
  }, [onNext, onPrev]);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        tracking = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target) {
        tracking = false;
        return;
      }
      if (target.closest(INTERACTIVE_SELECTOR)) {
        tracking = false;
        return;
      }
      if (isInsideHorizontalScrollable(target, el)) {
        tracking = false;
        return;
      }
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!tracking || e.changedTouches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = false;
      const touch = e.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (Math.abs(dx) < threshold || Math.abs(dx) <= Math.abs(dy) * 1.6) {
        return;
      }

      if (dx > 0) {
        onNextRef.current?.();
      } else {
        onPrevRef.current?.();
      }
    };

    const handleTouchCancel = () => {
      tracking = false;
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchCancel);
    };
  }, [enabled, threshold]);

  return ref;
}
