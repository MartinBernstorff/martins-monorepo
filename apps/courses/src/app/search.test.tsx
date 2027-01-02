import { screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";

import { openApp } from "./testing.tsx";

const search = async (user: ReturnType<typeof openApp>["user"], query: string) => {
  await user.keyboard("/");
  await user.type(await screen.findByRole("combobox", { name: "Search lessons" }), query);
};

it.each(["/", "/flow"])("opens the chapter that has the text, from %s", async (url) => {
  const { user } = openApp(url);
  await screen.findByRole("button", { name: /^(?:Flow|Kinds)/u });
  await search(user, "plenty room");
  expect(await screen.findByRole("option", { name: /Plenty of room/u })).toBeDefined();
  await user.keyboard("{Enter}");
  expect(await screen.findByRole("heading", { name: "Numbers" })).toBeDefined();
});

it("moves to another chapter of the open lesson, as often as asked", async () => {
  const { user } = openApp("/flow/kinds");
  await screen.findByText("What do you do?");
  const searchAndGoBack = async () => {
    await search(user, "who waits");
    await screen.findByRole("option", { name: /Who waits/u });
    await user.keyboard("{Enter}");
    await screen.findByRole("heading", { name: "Numbers" });
    await waitFor(() => {
      expect(screen.queryByRole("combobox")).toBeNull();
    });
    await user.keyboard("{ArrowLeft}");
    expect(await screen.findByRole("heading", { name: "Monday, 07:00" })).toBeDefined();
  };
  await searchAndGoBack();
  await searchAndGoBack();
});

it("says when nothing matches, and Escape stays on the page", async () => {
  const { user } = openApp("/flow/kinds");
  await screen.findByText("What do you do?");
  await search(user, "zebra");
  expect(await screen.findByText("0 results")).toBeDefined();
  await user.keyboard("{Escape}");
  await waitFor(() => {
    expect(screen.queryByRole("combobox")).toBeNull();
  });
  expect(screen.getByText("What do you do?")).toBeDefined();
});
