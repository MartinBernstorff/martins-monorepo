import { useLayoutEffect } from "react";
import type { RefObject } from "react";

export function useVisibleArea(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const follow = () => {
      const style = ref.current?.style;
      style?.setProperty("--visible-top", `${viewport?.offsetTop ?? 0}px`);
      style?.setProperty("--visible-height", `${viewport?.height ?? window.innerHeight}px`);
    };
    follow();
    viewport?.addEventListener("resize", follow);
    viewport?.addEventListener("scroll", follow);
    return () => {
      viewport?.removeEventListener("resize", follow);
      viewport?.removeEventListener("scroll", follow);
    };
  }, [ref]);
}
