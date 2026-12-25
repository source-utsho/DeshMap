import { useEffect, useState } from 'react';

/** The phone's time, each second while `on`: a position gets old by itself. */
export function useNow(on: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, 1000);
    tick();
    return () => clearInterval(timer);
  }, [on]);
  return now;
}
