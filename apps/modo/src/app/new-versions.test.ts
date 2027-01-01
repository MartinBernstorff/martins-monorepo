import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { followNewVersions } from "./new-versions.ts";

const MINUTE = 60_000;
const reload = vi.fn<() => void>();
const offer = vi.fn<() => void>();
let isOutdated = false;
let stop = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  isOutdated = false;
  stop = followNewVersions({
    isOutdated: async () => await Promise.resolve(isOutdated),
    reload,
    offer,
  });
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

async function returnToWindow() {
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(0);
}

function press() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "c" }));
}

test("reloads a page nobody has touched, and leaves a current one alone", async () => {
  await returnToWindow();
  expect(reload).not.toHaveBeenCalled();
  isOutdated = true;
  await returnToWindow();
  expect(reload).toHaveBeenCalledOnce();
  expect(offer).not.toHaveBeenCalled();
});

test("offers the new version once while in use, and reloads when idle", async () => {
  press();
  isOutdated = true;
  await returnToWindow();
  await returnToWindow();
  expect(offer).toHaveBeenCalledOnce();
  expect(reload).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(MINUTE - 1);
  expect(reload).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(reload).toHaveBeenCalledOnce();
});

test.each([
  "<dialog open></dialog>",
  '<div role="dialog"></div>',
  '<div role="alertdialog"></div>',
])("never reloads over %s", async (dialog) => {
  document.body.innerHTML = dialog;
  isOutdated = true;
  await vi.advanceTimersByTimeAsync(60 * MINUTE);
  expect(reload).not.toHaveBeenCalled();
  expect(offer).toHaveBeenCalledOnce();
});
