import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { isBlockingFailure, queryClient } from "@/shared/api";

type Failure = { error: unknown; href: string };

export function useBackgroundBlockingFailure(): { error: unknown; dismiss: () => void } | null {
  const router = useRouter();
  const href = useRouterState({ select: (state) => state.location.href });
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    const report = (error: unknown): boolean => {
      if (!isBlockingFailure(error)) return false;
      setFailure({ error, href: router.state.location.href });
      return true;
    };
    const unsubscribeQueries = queryClient.getQueryCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") report(event.action.error);
    });
    const unsubscribeMutations = queryClient.getMutationCache().subscribe((event) => {
      if (event.type === "updated" && event.action.type === "error") report(event.action.error);
    });
    const onRejection = (event: PromiseRejectionEvent) => {
      if (report(event.reason)) event.preventDefault();
    };
    globalThis.addEventListener("unhandledrejection", onRejection);
    return () => {
      unsubscribeQueries();
      unsubscribeMutations();
      globalThis.removeEventListener("unhandledrejection", onRejection);
    };
  }, [router]);

  if (failure === null || failure.href !== href) return null;
  return { error: failure.error, dismiss: () => setFailure(null) };
}
