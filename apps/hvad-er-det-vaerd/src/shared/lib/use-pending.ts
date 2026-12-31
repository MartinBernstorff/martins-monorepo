import { useState } from "react";

export function usePending() {
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const run = (task: () => Promise<unknown>) => {
    const settle = async () => {
      setIsPending(true);
      setError(null);
      try {
        await task();
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Noget gik galt.");
      }
      setIsPending(false);
    };
    void settle();
  };
  return { error, isPending, run };
}
