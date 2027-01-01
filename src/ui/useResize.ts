import { useEffect, useState, type RefObject } from 'react';

/**
 * A number that changes whenever things inside an element may have moved, for redoing measurements: after a
 * change in size, when blocks the browser had skipped get their real height, and when pictures and fonts arrive.
 */
export function useResize(element: RefObject<HTMLElement | null>): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const target = element.current;
    if (!target) return;
    let frame = 0;
    const changed = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setCount((n) => n + 1));
    };
    const observer = new ResizeObserver(changed);
    observer.observe(target);
    target.addEventListener('contentvisibilityautostatechange', changed, true);
    target.addEventListener('load', changed, true);
    document.fonts.addEventListener('loadingdone', changed);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      target.removeEventListener('contentvisibilityautostatechange', changed, true);
      target.removeEventListener('load', changed, true);
      document.fonts.removeEventListener('loadingdone', changed);
    };
  }, [element]);
  return count;
}
