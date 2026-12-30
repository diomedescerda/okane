import { useEffect, useState } from "react";

import { prefersReducedMotion, tallySteps } from "../lib/motion";
import { currentStyle } from "../styles";

/** Unless the style has its own count. */
const COUNT = { frames: 12, frameMs: 40, ease: undefined };

/** The last number each score showed, so coming back to a page does not count it again. */
const shown = new Map<string, number>();

// eslint-disable-next-line react-refresh/only-export-components
export function resetTallies(): void {
  shown.clear();
}

/** An amount that counts up or down to its new value, like the score at the end of a level. */
export function Tally({
  id,
  value,
  format,
}: {
  /** Which score this is; it remembers its last number under this name. */
  id: string;
  /** Leave it undefined while loading: the last number stays, dimmed. */
  value: number | undefined;
  format: (value: number) => string;
}) {
  const [number, setNumber] = useState(() => shown.get(id) ?? 0);

  useEffect(() => {
    if (value === undefined) return;
    const from = shown.get(id) ?? 0;
    const { frames, frameMs, ease } = currentStyle().motion.tally ?? COUNT;
    const steps = from === value || prefersReducedMotion() ? [value] : tallySteps(from, value, frames, ease);

    function show(next: number) {
      shown.set(id, next);
      setNumber(next);
    }
    show(steps.shift()!);
    const timer = setInterval(() => {
      if (steps.length === 0) clearInterval(timer);
      else show(steps.shift()!);
    }, frameMs);
    return () => clearInterval(timer);
  }, [id, value]);

  return <span className={value === undefined ? "opacity-40" : undefined}>{format(number)}</span>;
}
