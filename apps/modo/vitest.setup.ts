import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

Element.prototype.getAnimations ??= () => [];
Element.prototype.scrollIntoView ??= () => {};

Object.defineProperties(HTMLElement.prototype, {
  clientWidth: { configurable: true, get: () => window.innerWidth },
  clientHeight: { configurable: true, get: () => window.innerHeight },
  offsetWidth: { configurable: true, get: () => window.innerWidth },
  offsetHeight: { configurable: true, get: () => window.innerHeight },
});

afterEach(() => {
  cleanup();
});
