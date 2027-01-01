import type { Task } from "@martins-monorepo/modo-model";
import { useEffect, useState } from "react";

import { delayUntilNext } from "../model/snooze-time.ts";

export function useNow(tasks: readonly Task[]) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => {
      setNow(new Date());
    };
    const times = tasks.map(({ snoozedUntil }) => snoozedUntil);
    const delay = delayUntilNext(times, now);
    const elapsed = Date.now() - now.getTime();
    const timer = delay === null ? undefined : setTimeout(update, Math.max(0, delay - elapsed));
    document.addEventListener("visibilitychange", update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [tasks, now]);
  return now;
}
