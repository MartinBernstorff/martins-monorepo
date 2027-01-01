import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export function FocusAtOnce({ target }: { target: RefObject<HTMLInputElement | null> }) {
  useLayoutEffect(() => {
    target.current?.focus();
  }, [target]);
  return null;
}
