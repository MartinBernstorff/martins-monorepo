import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { followChanges } from "./live-updates.ts";

const sources: FakeEventSource[] = [];

class FakeEventSource extends EventTarget {
  isClosed = false;
  constructor() {
    super();
    sources.push(this);
  }
  close() {
    this.isClosed = true;
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("EventSource", FakeEventSource);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sources.length = 0;
});

test("reports changes, and reconnects after an error or a long silence", () => {
  const onChange = vi.fn<() => void>();
  const stop = followChanges(onChange);
  sources[0]?.dispatchEvent(new Event("message"));
  expect(onChange).toHaveBeenCalledOnce();

  vi.advanceTimersByTime(40_000);
  sources[0]?.dispatchEvent(new Event("heartbeat"));
  vi.advanceTimersByTime(40_000);
  expect(sources).toHaveLength(1);
  vi.advanceTimersByTime(10_000);
  expect(sources).toHaveLength(2);
  expect(sources[0]?.isClosed).toBe(true);

  sources[1]?.dispatchEvent(new Event("error"));
  vi.advanceTimersByTime(3000);
  expect(sources).toHaveLength(3);
  sources[2]?.dispatchEvent(new Event("message"));
  expect(onChange).toHaveBeenCalledTimes(2);

  stop();
  vi.advanceTimersByTime(100_000);
  expect(sources).toHaveLength(3);
  expect(sources[2]?.isClosed).toBe(true);
});
