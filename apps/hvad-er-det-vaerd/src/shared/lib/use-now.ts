import { useEffect, useState } from "react";

import { TimestampSchema } from "../api/contract.ts";

const TICK_MS = 200;
const currentTime = () => TimestampSchema.parse(Date.now());

export function useNow(isTicking: boolean) {
  const [now, setNow] = useState(currentTime);
  useEffect(() => {
    if (!isTicking) {
      return;
    }
    const timer = window.setInterval(() => {
      setNow(currentTime());
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
    };
  }, [isTicking]);
  return now;
}
