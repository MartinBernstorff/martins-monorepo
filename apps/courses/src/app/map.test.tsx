import { screen, waitFor, within } from "@testing-library/react";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { FLOW, KINDS, LESSON, openApp } from "./testing.tsx";

const map = async () => await screen.findByRole("button", { name: /^Kinds/u });

const openMenu = async (user: ReturnType<typeof openApp>["user"], name: RegExp) => {
  await user.pointer({
    keys: "[MouseRight]",
    target: await screen.findByRole("button", { name }),
  });
  return await screen.findByRole("menu");
};
const selectedTitle = () =>
  within(screen.getByRole("region", { name: "Selected topic", hidden: true })).getByRole(
    "heading",
    { hidden: true },
  ).textContent;

describe("the map", () => {
  it("opens a course from the list", async () => {
    const { user } = openApp("/");
    await user.click(await screen.findByRole("button", { name: /Flow/u }));
    expect(await screen.findByRole("heading", { name: "Flow" })).toBeDefined();
  });

  it("makes a far topic a goal and marks the first step towards it", async () => {
    const { user } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: /^Limits/u }));
    await user.keyboard("g");
    expect(await screen.findByText("On the way to Limits")).toBeDefined();
    expect(screen.getByRole("button", { name: "Limits Goal" })).toBeDefined();
    expect(
      screen.getByText("Pick where to go next. 3 lessons to go, up to and including Limits."),
    ).toBeDefined();
  });

  it("folds what does not lead to a goal, and opens it again on request", async () => {
    const { user } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: /^Little's law/u }));
    await user.keyboard("g");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Limits/u })).toBeNull();
    });
    await user.keyboard("e");
    expect(await screen.findByRole("button", { name: /^Limits/u })).toBeDefined();
    await user.keyboard("e");
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /^Limits/u })).toBeNull();
    });
    await user.keyboard("a");
    expect(await screen.findByRole("button", { name: /^Limits/u })).toBeDefined();
  });

  it("sets a topic aside with what only it leads to, and undoes it", async () => {
    const { user, store } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: /^Little's law/u }));
    expect(screen.getByText("Only this leads to: Limits")).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Set aside 2 topics" }));
    await waitFor(async () => {
      expect((await store.topics(FLOW)).map(({ setAside }) => setAside)).toStrictEqual([
        false,
        true,
        false,
      ]);
    });
    expect(screen.queryByRole("button", { name: /^Limits/u })).toBeNull();
    await user.keyboard("z");
    expect(await screen.findByRole("button", { name: /^Limits/u })).toBeDefined();
  });

  it("puts a topic back later", async () => {
    const { user } = openApp("/flow");
    await map();
    await user.click(screen.getByRole("button", { name: /^Limits/u }));
    await user.keyboard("x");
    await screen.findByText("You set aside 1 topic.");
    await user.keyboard("p");
    await user.click(await screen.findByRole("option", { name: "Limits" }));
    expect(await screen.findByRole("button", { name: /^Limits/u })).toBeDefined();
  });

  it("renames a topic that has no lesson yet", async () => {
    const { user, store } = openApp("/flow");
    await map();
    expect(screen.queryByRole("button", { name: "Rename" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Limits/u }));
    await user.keyboard("r");
    const input = await screen.findByRole("textbox", { name: "Topic title" });
    await user.clear(input);
    await user.type(input, "WIP limits{Enter}");
    expect(await screen.findByRole("button", { name: /^WIP limits/u })).toBeDefined();
    await waitFor(async () => {
      expect((await store.topics(FLOW))[2]?.title).toBe("WIP limits");
    });
  });

  it("shows the mission and saves a new one", async () => {
    const { user, store } = openApp("/flow");
    expect(await screen.findByText("Learn flow.")).toBeDefined();
    await user.keyboard("m");
    const input = await screen.findByRole("textbox", { name: "Mission" });
    await user.clear(input);
    await user.type(input, "Run a clinic.");
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(await screen.findByText("Run a clinic.")).toBeDefined();
    await waitFor(async () => {
      expect(await store.mission(FLOW)).toBe("Run a clinic.");
    });
  });

  it("leaves the mission alone when editing is cancelled", async () => {
    const { user } = openApp("/flow");
    await screen.findByText("Learn flow.");
    await user.keyboard("m");
    await user.type(await screen.findByRole("textbox", { name: "Mission" }), "No{Escape}");
    expect(await screen.findByText("Learn flow.")).toBeDefined();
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
    await user.keyboard("n");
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

  it("offers the same actions on right-click as below the map", async () => {
    const { user } = openApp("/flow");
    await map();
    const menu = await openMenu(user, /^Limits/u);
    const offered = within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(selectedTitle()).toBe("Limits");
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    const detail = screen.getByRole("region", { name: "Selected topic" });
    expect(offered).toStrictEqual(
      within(detail)
        .getAllByRole("button")
        .map((button) => button.textContent),
    );
  });

  it("runs a menu action by its hotkey and closes the menu", async () => {
    const { user } = openApp("/flow");
    await map();
    await openMenu(user, /^Limits/u);
    await user.keyboard("g");
    expect(await screen.findByRole("button", { name: "Limits Goal" })).toBeDefined();
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
  });

  it("keeps the selection while the arrow keys move through the menu", async () => {
    const { user } = openApp("/flow");
    await map();
    await openMenu(user, /^Limits/u);
    await user.keyboard("{ArrowUp}");
    expect(selectedTitle()).toBe("Limits");
  });

  it("opens a lesson from the menu", async () => {
    const { user } = openApp("/flow");
    await map();
    const menu = await openMenu(user, /^Kinds/u);
    await user.click(within(menu).getByRole("menuitem", { name: "Open" }));
    expect(await screen.findByRole("heading", { name: "Monday, 07:00" })).toBeDefined();
  });

  it("renames from the menu, ready to type", async () => {
    const { user } = openApp("/flow");
    await map();
    const menu = await openMenu(user, /^Limits/u);
    await user.click(within(menu).getByRole("menuitem", { name: "Rename" }));
    const input = await screen.findByRole("textbox", { name: "Topic title" });
    await waitFor(() => {
      expect(screen.queryByRole("menu")).toBeNull();
    });
    expect(document.activeElement).toBe(input);
  });

  it("asks before deleting a lesson from the menu", async () => {
    const { user, store } = openApp("/flow");
    await map();
    const menu = await openMenu(user, /^Kinds/u);
    await user.click(within(menu).getByRole("menuitem", { name: "Delete lesson" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(await store.lesson(FLOW, KINDS)).toContain("Monday, 07:00");
    await user.click(within(dialog).getByRole("button", { name: "Delete lesson" }));
    expect(await screen.findByRole("button", { name: "Kinds Next" })).toBeDefined();
  });

  it("explains when the course cannot be loaded", async () => {
    openApp("/missing");
    expect(
      await screen.findByText(/Couldn’t load this course/u, {}, { timeout: 6000 }),
    ).toBeDefined();
  }, 10_000);
});
