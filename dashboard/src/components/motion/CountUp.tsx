import { useEffect, useRef, useState } from "react";

type CountUpProps = { value: number; decimals?: number; prefix?: string; suffix?: string; duration?: number };

/** A lightweight Count Up primitive, adapted for the Odysseus data terminal. */
export function CountUp({ value, decimals = 0, prefix = "", suffix = "", duration = 420 }: CountUpProps) {
  const displayed = useRef(value);
  const [rendered, setRendered] = useState(value);

  useEffect(() => {
    const start = displayed.current;
    const startedAt = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const next = start + (value - start) * eased;
      displayed.current = next;
      setRendered(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  return <>{prefix}{rendered.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}{suffix}</>;
}
