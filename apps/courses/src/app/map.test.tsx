import { screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { FLOW, KINDS, LESSON, openApp } from "./testing.tsx";

const map = async () => await screen.findByRole("button", { name: /^Kinds/u });

describe("the map", () => {
  it("opens a course from the list", async () => {
    const { user } = openApp("/");
    await user.click(await screen.findByRole("button", { name: /Flow/u }));
    expect(await screen.findByRole("heading", { name: "Flow" })).toBeDefined();
  });

  it("sets a far topic as destination and marks the first step towards it", async () => {
    const { user } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: /^Limits/u }));
    expect(screen.getByText(/2 lessons before it: Kinds, then Little's law/u)).toBeDefined();
    await user.keyboard("d");
    expect(await screen.findByText("On the way to Limits")).toBeDefined();
    expect(screen.getByRole("button", { name: "Limits Destination" })).toBeDefined();
    expect(
      screen.getByText("Pick where to go next. 3 lessons to go, up to and including Limits."),
    ).toBeDefined();
  });

  it("moves the selection with the arrow keys", async () => {
    const { user } = openApp("/flow");
    await map();
    await user.keyboard("{ArrowDown}");
    const detail = await screen.findByRole("region", { name: "Selected topic" });
    await waitFor(() => {
      expect(within(detail).getByRole("heading").textContent).toBe("Little's law");
    });
  });

  it("writes a lesson for the learner's own topic", async () => {
    const { promise, resolve } = Promise.withResolvers<string>();
    const { user } = openApp("/flow", () => Effect.promise(async () => await promise));
    await map();
    await user.keyboard("/");
    await user.keyboard("Checklists{Enter}");
    expect(await screen.findByRole("button", { name: "Checklists Writing…" })).toBeDefined();
    resolve(LESSON);
    expect(
      await screen.findByRole("button", { name: "Checklists Ready" }, { timeout: 6000 }),
    ).toBeDefined();
  }, 10_000);

  it("deletes a lesson only after confirmation, and keeps the topic", async () => {
    const { user, store } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: "Delete lesson" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(await store.lesson(FLOW, KINDS)).toContain("Monday, 07:00");
    await user.click(within(dialog).getByRole("button", { name: "Delete lesson" }));
    expect(await screen.findByRole("button", { name: "Kinds Next" })).toBeDefined();
    await waitFor(async () => {
      await expect(store.lesson(FLOW, KINDS)).rejects.toThrow("There is no lesson for kinds");
    });
  });

  it("explains when the course cannot be loaded", async () => {
    openApp("/missing");
    expect(
      await screen.findByText(/Couldn’t load this course/u, {}, { timeout: 6000 }),
    ).toBeDefined();
  }, 10_000);
});
