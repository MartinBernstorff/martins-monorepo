import { cleanup, screen, waitFor } from "@testing-library/react";
import { expect, test } from "vitest";

import { cardsIn, openApp } from "./testing.tsx";

test("opens with the last seen board while the server can't be reached, and says so", async () => {
  const app = await openApp();
  await app.addTask("Seen");
  await app.open();
  await waitFor(() => {
    expect(cardsIn("To do")).toStrictEqual(["Seen"]);
  });
  cleanup();

  app.setOffline(true);
  await app.open();
  expect(cardsIn("To do")).toStrictEqual(["Seen"]);
  expect(await screen.findByText(/may be out of date/u, {}, { timeout: 4000 })).toBeDefined();

  app.setOffline(false);
  await app.addTask("New");
  app.notifyBrowsers();
  await waitFor(() => {
    expect(cardsIn("To do")).toStrictEqual(["Seen", "New"]);
  });
  expect(screen.queryByText(/may be out of date/u)).toBeNull();
});

test("ignores a saved board it can't read", async () => {
  const app = await openApp();
  await app.addTask("Stored");
  localStorage.setItem("modo:saved:tasks", '[{"id":1}]');
  localStorage.setItem("modo:saved:boards", "{");
  await app.open();
  expect(cardsIn("To do")).toStrictEqual(["Stored"]);
});
