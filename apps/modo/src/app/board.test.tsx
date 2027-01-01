import { act, createEvent, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import {
  NewBoardSchema,
  TaskLinkSchema,
  TaskSchema,
  UrlPatternSchema,
} from "@martins-monorepo/modo-model";

import { card, cardsIn, hover, inFuture, openApp } from "./testing.tsx";

const selectedCard = () => screen.getByRole("listitem", { current: true }).textContent;
const opacity = (element: Element) => Number(getComputedStyle(element).opacity);
const withNotes = (notes: string) => TaskSchema.shape.notes.parse(notes);
const hrefOf = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

const focusedName = () => document.activeElement?.getAttribute("aria-label");

describe("with the keyboard", () => {
  test("C creates a task from typed text, at the bottom of the default column", async () => {
    const app = await openApp();
    await app.addTask("First");
    await app.open();
    await app.user.keyboard("c");
    await app.user.type(await screen.findByLabelText("Title"), "Second");
    await app.user.type(screen.getByLabelText("Link"), "example.com/a");
    await app.user.type(screen.getByLabelText("Notes"), "one{Enter}two");
    await app.user.keyboard("{Control>}{Enter}{/Control}");

    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["First", "Second"]);
    });
    await waitFor(async () => {
      expect(await app.stored("Second")).toMatchObject({
        link: "https://example.com/a",
        notes: "one\ntwo",
        snoozedUntil: null,
      });
    });
    expect(screen.queryByRole("dialog", { name: "New task" })).toBeNull();
  });

  test("Enter saves, and a task without a title is not saved", async () => {
    const app = await openApp();
    await app.open();
    await app.user.keyboard("c");
    await app.user.type(await screen.findByLabelText("Title"), "{Enter}");
    expect(await screen.findByText("Give the task a title")).toBeDefined();
    await app.user.type(screen.getByLabelText("Title"), "Now{Enter}");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["Now"]);
    });
  });

  test("S edits the snooze of a hovered task, and otherwise shows snoozed tasks", async () => {
    const app = await openApp();
    await app.addTask("Awake");
    await app.addTask("Asleep", { snoozedUntil: inFuture(600) });
    await app.open();
    expect(cardsIn("To do")).toStrictEqual(["Awake"]);

    await app.user.keyboard("s");
    expect(cardsIn("To do")).toStrictEqual(["Awake", "Asleep"]);
    expect(screen.queryByRole("dialog")).toBeNull();

    hover(card("Awake"));
    await app.user.keyboard("s");
    const field = await screen.findByLabelText("Snooze until");
    await waitFor(() => {
      expect(document.activeElement).toBe(field);
    });
    await app.user.type(field, "nonsense", { initialSelectionStart: 0, initialSelectionEnd: 99 });
    expect(screen.getByText(/Not a date/u)).toBeDefined();
    await app.user.clear(field);
    await app.user.type(field, "in 3 hours{Enter}");
    await waitFor(async () => {
      expect((await app.stored("Awake"))?.snoozedUntil).not.toBeNull();
    });
  });

  test("Space snoozes until tomorrow, and back", async () => {
    const app = await openApp();
    await app.addTask("Later");
    await app.open();
    hover(card("Later"));
    await app.user.keyboard(" ");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual([]);
    });
    expect(screen.getByRole("button", { name: "Show snoozed tasks (1)" })).toBeDefined();
    hover(null);
    await app.user.keyboard("s");
    hover(card("Later"));
    await app.user.keyboard(" ");
    await screen.findByRole("button", { name: "Show snoozed tasks (0)" });
  });

  test("Tab and A move a task, and the column hotkeys give way to the task's", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("{Tab}");
    await waitFor(() => {
      expect(cardsIn("Doing")).toStrictEqual(["Card"]);
    });
    hover(card("Card"));
    await app.user.keyboard("{Shift>}{Tab}{/Shift}");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["Card"]);
    });
    hover(card("Card"));
    await app.user.keyboard("{Shift>}d{/Shift}");
    expect((await screen.findByRole("alertdialog")).textContent).toContain("Delete “Card”?");
    await app.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
    });
    await app.user.keyboard("a");
    await waitFor(async () => {
      expect((await app.stored("Card"))?.columnId).toBe(app.columnId("Archive"));
    });
  });

  test("W focuses one task at a time, and Escape leaves", async () => {
    const app = await openApp();
    await app.addTask("One");
    await app.addTask("Two");
    await app.open();
    hover(card("One"));
    await app.user.keyboard("w");
    const overlay = await screen.findByRole("region", { name: "Focused task" });
    expect(within(overlay).getByText("One")).toBeDefined();
    await app.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Focused task" })).toBeNull();
    });
    hover(card("Two"));
    await app.user.keyboard("w");
    await screen.findByRole("region", { name: "Focused task" });
    await app.user.keyboard("a");
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: "Focused task" })).toBeNull();
    });
  });

  test("/ shows only matching tasks, also snoozed and archived ones, and Shift+W focuses the selected one", async () => {
    const app = await openApp();
    const notes = (await app.addTask("Milk", { notes: withNotes("for the bread") })).notes;
    await app.addTask("Eggs");
    await app.addTask("Bread", { notes, snoozedUntil: inFuture(60) });
    await app.addTask("Breadcrumbs", { columnId: app.columnId("Archive") });
    await app.open();
    await app.user.keyboard("/");
    await app.user.type(await screen.findByRole("searchbox"), "BREAD");
    expect(cardsIn("To do")).toStrictEqual(["Milk", "Bread"]);
    expect(cardsIn("Archive")).toStrictEqual(["Breadcrumbs"]);
    expect(screen.getByText("3 tasks")).toBeDefined();
    expect(selectedCard()).toContain("Milk");
    await app.user.keyboard("{ArrowDown}");
    expect(selectedCard()).toContain("Bread");
    await app.user.keyboard("{ArrowUp}{ArrowUp}");
    expect(selectedCard()).toContain("Breadcrumbs");
    await app.user.keyboard("{Shift>}w{/Shift}");
    const overlay = await screen.findByRole("region", { name: "Focused task" });
    expect(within(overlay).getByText("Breadcrumbs")).toBeDefined();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(cardsIn("To do")).toStrictEqual(["Milk", "Eggs"]);
  });

  test("the board's hotkeys wait while typing a search, and work after clicking the board", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.addTask("Other");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("/");
    const input = await screen.findByRole("searchbox");
    await app.user.type(input, "ca");
    expect(input).toHaveProperty("value", "ca");
    expect(cardsIn("To do")).toStrictEqual(["Card"]);

    await app.user.click(screen.getByRole("main"));
    hover(card("Card"));
    await app.user.keyboard("{Tab}");
    await waitFor(() => {
      expect(cardsIn("Doing")).toStrictEqual(["Card"]);
    });
    expect(cardsIn("To do")).toStrictEqual([]);
    await app.user.keyboard("/");
    expect(document.activeElement).toBe(input);
    await app.user.click(screen.getByRole("main"));
    await app.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["Other"]);
    });
    expect(screen.queryByRole("searchbox")).toBeNull();
  });
});

describe("the composer", () => {
  test("Tab goes title, snooze, link, column, notes, buttons, and wraps both ways", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("e");
    await screen.findByRole("dialog", { name: "Edit task" });
    expect(focusedName()).toBe("Title");
    for (const name of ["Snooze until", "Link", "Column", "Notes"]) {
      // oxlint-disable-next-line no-await-in-loop -- one key press after the other
      await app.user.keyboard("{Tab}");
      expect(focusedName()).toBe(name);
    }
    await app.user.keyboard("{Tab}");
    expect(document.activeElement?.textContent).toContain("Cancel");
    await app.user.keyboard("{Tab}");
    expect(document.activeElement?.textContent).toContain("Save");
    await app.user.keyboard("{Tab}");
    expect(focusedName()).toBe("Title");
    await app.user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(document.activeElement?.textContent).toContain("Save");
    expect(cardsIn("To do")).toStrictEqual(["Card"]);
  });

  test("Enter on Cancel cancels", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("e");
    await app.user.type(await screen.findByLabelText("Title"), " changed");
    screen.getByRole("button", { name: "Cancel" }).focus();
    await app.user.keyboard("{Enter}");
    expect(screen.queryByRole("dialog", { name: "Edit task" })).toBeNull();
    expect(cardsIn("To do")).toStrictEqual(["Card"]);
  });

  test("Enter picks the highlighted column, and a second Enter saves", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("e{Tab}{Tab}{Tab}doi");
    await screen.findByRole("option", { name: "Doing" });
    await app.user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Edit task" })).toBeDefined();
    await app.user.keyboard("{Enter}");
    await waitFor(() => {
      expect(cardsIn("Doing")).toStrictEqual(["Card"]);
    });
    expect(screen.queryByRole("dialog", { name: "Edit task" })).toBeNull();
  });

  test("Escape closes the column list first, and then the composer", async () => {
    const app = await openApp();
    await app.open();
    await app.user.keyboard("c{Tab}{Tab}{Tab}doi");
    await screen.findByRole("option", { name: "Doing" });
    await app.user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("option")).toBeNull();
    });
    expect(screen.getByRole("dialog", { name: "New task" })).toBeDefined();
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "New task" })).toBeNull();
  });

  test("E on another task saves the current one, unless it can't be saved", async () => {
    const app = await openApp();
    await app.addTask("One");
    await app.addTask("Two");
    await app.open();
    hover(card("One"));
    await app.user.keyboard("e");
    await app.user.type(await screen.findByLabelText("Title"), "!");
    act(() => {
      screen.getByLabelText("Title").blur();
    });
    hover(card("Two"));
    await app.user.keyboard("e");
    await waitFor(() => {
      expect(screen.getByLabelText("Title")).toHaveProperty("value", "Two");
    });
    expect(cardsIn("To do")).toStrictEqual(["One!", "Two"]);

    await app.user.clear(screen.getByLabelText("Title"));
    act(() => {
      screen.getByLabelText("Title").blur();
    });
    hover(card("One!"));
    await app.user.keyboard("e");
    expect(screen.getByText("Give the task a title")).toBeDefined();
    expect(screen.getByLabelText("Title")).toHaveProperty("value", "");
    expect(focusedName()).toBe("Title");
  });

  test("saving keeps a move made on the board while it was open", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    hover(card("Card"));
    await app.user.keyboard("e");
    await app.user.type(await screen.findByLabelText("Title"), "!");
    act(() => {
      screen.getByLabelText("Title").blur();
    });
    await app.user.keyboard("{Tab}");
    await waitFor(() => {
      expect(cardsIn("Doing")).toStrictEqual(["Card"]);
    });
    await app.user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(async () => {
      expect(await app.stored("Card!")).toMatchObject({ columnId: app.columnId("Doing") });
    });
  });

  test("an untouched new task is dropped, and Escape closes from the board too", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.open();
    await app.user.keyboard("c");
    await screen.findByRole("dialog", { name: "New task" });
    act(() => {
      screen.getByLabelText("Title").blur();
    });
    hover(card("Card"));
    await app.user.keyboard("e");
    await screen.findByRole("dialog", { name: "Edit task" });
    act(() => {
      screen.getByLabelText("Title").blur();
    });
    await app.user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Edit task" })).toBeNull();
    expect(cardsIn("To do")).toStrictEqual(["Card"]);
  });

  test("Shift+C creates a column after the last one", async () => {
    const app = await openApp();
    await app.open();
    await app.user.keyboard("{Shift>}c{/Shift}");
    await app.user.type(await screen.findByLabelText("Title"), "Waiting{Enter}");
    await screen.findByRole("region", { name: "Waiting" });
    const columns = screen.getAllByRole("list").map((list) => list.getAttribute("aria-label"));
    expect(columns.at(-1)).toBe("Tasks in Waiting");
  });
});

describe("search and the composer", () => {
  test("only one is open: editing a match closes the search, and searching saves the edit", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.addTask("Other");
    await app.open();
    await app.user.keyboard("/");
    await app.user.type(await screen.findByRole("searchbox"), "ca{Enter}");
    const title = await screen.findByLabelText("Title");
    expect(screen.queryByRole("searchbox")).toBeNull();
    await app.user.clear(title);
    await app.user.type(title, "Renamed");
    await app.user.click(screen.getByRole("button", { name: /^Search/u }));
    expect(document.activeElement).toBe(await screen.findByRole("searchbox"));
    expect(screen.queryByLabelText("Title")).toBeNull();
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["Renamed", "Other"]);
    });
  });

  test("the search bar counts matches on other boards", async () => {
    const app = await openApp();
    await app.addTask("Card");
    await app.run(
      app.store.addBoard(NewBoardSchema.parse({ id: crypto.randomUUID(), title: "Zoo" })),
    );
    const boards = await app.run(app.store.boards);
    const columnId = TaskSchema.shape.columnId.parse(
      boards.find(({ title }) => title === "Zoo")?.defaultColumnId,
    );
    await app.addTask("Cage", { columnId });
    await app.open();
    await app.user.keyboard("/");
    await app.user.type(await screen.findByRole("searchbox"), "ca");
    expect(screen.getByText("1 task · 1 on other boards")).toBeDefined();
  });
});

describe("undo", () => {
  test("brings a deleted task back to its place, and redo deletes it again", async () => {
    const app = await openApp();
    await app.addTask("One");
    await app.addTask("Two");
    await app.addTask("Three");
    await app.open();
    hover(card("Two"));
    await app.user.keyboard("{Shift>}d{/Shift}");
    await screen.findByRole("alertdialog");
    await app.user.keyboard("{Enter}");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["One", "Three"]);
    });
    await app.user.keyboard("{Control>}z{/Control}");
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["One", "Two", "Three"]);
    });
    await app.user.keyboard("{Control>}{Shift>}z{/Shift}{/Control}");
    await waitFor(async () => {
      expect(await app.stored("Two")).toBeUndefined();
    });
  });

  test("keeps what changed elsewhere, and says when nothing is left", async () => {
    const app = await openApp();
    const task = await app.addTask("Mine");
    await app.open();
    hover(card("Mine"));
    await app.user.keyboard("{Tab}");
    await waitFor(async () => {
      expect((await app.stored("Mine"))?.columnId).toBe(app.columnId("Doing"));
    });
    const place = { columnId: app.columnId("Archive"), afterTaskId: null };
    await app.run(app.store.changeTask(task.id, { place }));
    app.notifyBrowsers();
    await waitFor(() => {
      expect(cardsIn("Doing")).toStrictEqual([]);
    });
    await app.user.keyboard("{Control>}z{/Control}");
    expect(await screen.findByText(/Nothing to undo: it has changed since/u)).toBeDefined();
    expect((await app.stored("Mine"))?.columnId).toBe(app.columnId("Archive"));
  });

  test("a change the server refuses is taken back", async () => {
    const app = await openApp();
    await app.addTask("Stay");
    await app.open();
    app.failWith("The disk is full");
    hover(card("Stay"));
    await app.user.keyboard("{Tab}");
    expect(await screen.findByText(/The disk is full/u)).toBeDefined();
    await waitFor(() => {
      expect(cardsIn("To do")).toStrictEqual(["Stay"]);
    });
    app.failWith(null);
    await app.user.keyboard("{Control>}z{/Control}");
    expect(await screen.findByText("Nothing to undo")).toBeDefined();
  });
});

test("shows what another browser changed, without a reload", async () => {
  const app = await openApp();
  await app.open();
  await app.addTask("From my phone");
  app.notifyBrowsers();
  await waitFor(() => {
    expect(cardsIn("To do")).toStrictEqual(["From my phone"]);
  });
});

test("a snoozed task comes back by itself", async () => {
  const app = await openApp();
  await app.addTask("Soon", { snoozedUntil: inFuture(0.01) });
  await app.open();
  await waitFor(
    () => {
      expect(cardsIn("To do")).toStrictEqual(["Soon"]);
    },
    { timeout: 3000 },
  );
});

test("dragging puts a card below the one it is dropped on", async () => {
  const app = await openApp();
  await app.addTask("One");
  await app.addTask("Two");
  await app.addTask("Three");
  await app.open();
  const dataTransfer = { setData: () => {}, effectAllowed: "" };
  fireEvent.dragStart(screen.getByText("One"), { dataTransfer });
  const target = screen.getByText("Two");
  const over = createEvent.dragOver(target, { dataTransfer });
  Object.defineProperty(over, "clientY", { value: 10 });
  fireEvent(target, over);
  fireEvent.drop(target, { dataTransfer });
  await waitFor(() => {
    expect(cardsIn("To do")).toStrictEqual(["Two", "One", "Three"]);
  });
});

test("a card that leaves its column fades out, and can't be used meanwhile", async () => {
  const app = await openApp();
  await app.addTask("One");
  await app.open();
  const leaving = card("One");
  expect(opacity(leaving)).toBe(1);

  hover(leaving);
  await app.user.keyboard("{Tab}");
  await waitFor(() => {
    expect(leaving.getAttribute("aria-hidden")).toBe("true");
  });
  expect(leaving.isConnected).toBe(true);
  expect(leaving.matches("[data-task-id]")).toBe(false);
  expect(opacity(card("One"))).toBeLessThan(1);

  await waitFor(() => {
    expect(leaving.isConnected).toBe(false);
    expect(opacity(card("One"))).toBe(1);
  });
});

test("a card opens its link, or the board's pattern", async () => {
  const app = await openApp();
  await app.addTask("Linked", { link: TaskLinkSchema.parse("https://example.com/a") });
  await app.addTask("A & B");
  const urlPattern = UrlPatternSchema.parse("obsidian://open?file={title}");
  for (const { id } of await app.run(app.store.boards)) {
    // oxlint-disable-next-line no-await-in-loop -- there is only one board
    await app.run(app.store.changeBoard(id, { urlPattern }));
  }
  await app.open();
  expect(hrefOf("Linked")).toBe("https://example.com/a");
  expect(hrefOf("A & B")).toBe("obsidian://open?file=A%20%26%20B");
});

test("deleting a column asks where its tasks go", async () => {
  const app = await openApp();
  await app.addTask("Card", { columnId: app.columnId("Doing") });
  await app.open();
  hover(screen.getByRole("region", { name: "Doing" }));
  await app.user.keyboard("{Shift>}d{/Shift}");
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Move its task to")).toBeDefined();
  await app.user.click(within(dialog).getByRole("button", { name: "Delete" }));
  await waitFor(() => {
    expect(screen.queryByRole("region", { name: "Doing" })).toBeNull();
  });
  await waitFor(() => {
    expect(cardsIn("To do")).toStrictEqual(["Card"]);
  });
});

test("a new board opens with its own columns, and is remembered", async () => {
  const app = await openApp();
  await app.addTask("Old");
  await app.open();
  await app.user.keyboard("{Shift>}b{/Shift}");
  await app.user.type(await screen.findByLabelText("Title"), "Home{Enter}");
  await screen.findByRole("button", { name: "Board: Home" });
  expect(cardsIn("To do")).toStrictEqual([]);
  expect(localStorage.getItem("modo:last-board")).not.toBeNull();
});
