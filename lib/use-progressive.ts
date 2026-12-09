// Long track lists (Liked Songs has hundreds) must not freeze navigation: render what fits on
// screen right away, then the rest in small batches between frames, so clicks keep responding.
import { useEffect, useState } from "react";

export function useProgressiveCount(total: number, first = 40, step = 80) {
  const [count, setCount] = useState(() => Math.min(total, first));
  useEffect(() => {
    if (count >= total) return;
    // After the browser has painted (and handled any input), add the next batch.
    let id = 0;
    const raf = requestAnimationFrame(() => {
      id = window.setTimeout(() => setCount((c) => Math.min(total, c + step)), 0);
    });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(id);
    };
  }, [count, total, step]);
  // A shorter list (search filter) shows at once; a longer one keeps growing from here.
  return Math.min(count, total);
}
