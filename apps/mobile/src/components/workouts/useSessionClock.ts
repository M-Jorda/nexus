import { useEffect, useState } from 'react';

// Current time, refreshed every `intervalMs` while `active` — drives the
// session stopwatch and the rest countdown. Values are always derived from
// timestamps (startedAt, the rest end), so a locked screen or a backgrounded
// app shows the right time again as soon as it renders.
export function useSessionClock(active: boolean, intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) {
      return;
    }
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [active, intervalMs]);
  return now;
}
