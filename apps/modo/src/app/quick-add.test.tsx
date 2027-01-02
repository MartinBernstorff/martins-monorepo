import {
  NewBoardSchema,
  TagGroupsSchema,
  tagGroupsFromText,
  tagsOf,
} from "@martins-monorepo/modo-model";
import { screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";

import { card, cardsIn, openApp } from "./testing.tsx";

const groups = (text: string) => TagGroupsSchema.parse(tagGroupsFromText(text, []));

type App = Awaited<ReturnType<typeof openApp>>;

async function openWithTags(text: string) {
  const app = await openApp();
  const [board] = await app.run(app.store.boards);
  if (board === undefined) {
    throw new Error("There is no board");
  }
  await app.run(app.store.changeBoard(board.id, { tagGroups: groups(text) }));
  return { ...app, board };
}

async function tagsOn({ run, store, stored }: App, title: string) {
  const [boards, task] = await Promise.all([run(store.boards), stored(title)]);
  const tagGroups = boards.flatMap((board) => board.tagGroups);
  return task && tagsOf(tagGroups, task.tagIds).map((tag) => tag.title);
}

const titleField = async () => await screen.findByLabelText<HTMLInputElement>("Title");
const press = (name: string) => screen.getByRole("button", { name });

test("one tap on a tag adds the task, and the next can be typed at once", async () => {
  const app = await openWithTags("Where: Errand, Call");
  await app.open();
  await app.user.keyboard("q");
  const title = await titleField();
  await app.user.type(title, "Milk");
  await app.user.click(press("Errand"));
  expect(title.value).toBe("");
  expect(document.activeElement).toBe(title);
  await app.user.keyboard("Anna");
  await app.user.click(press("Call"));
  await app.user.keyboard("Plain{Enter}");

  await waitFor(async () => {
    expect(await tagsOn(app, "Plain")).toStrictEqual([]);
  });
  expect(await app.run(app.store.tasks)).toHaveLength(3);
  expect(await tagsOn(app, "Milk")).toStrictEqual(["Errand"]);
  expect((await app.stored("Milk"))?.columnId).toBe(app.board.defaultColumnId);
  expect(await tagsOn(app, "Anna")).toStrictEqual(["Call"]);

  await app.user.click(press("Open board"));
  await screen.findByRole("region", { name: "To do" });
  expect(cardsIn("To do")).toStrictEqual(["Milk", "Anna", "Plain"]);
  expect(card("Milk").textContent).toContain("Errand");
});

test("a tag without a title adds nothing, and its hotkey works while typing", async () => {
  const app = await openWithTags("Where: Errand, Call");
  await app.open("/add");
  await titleField();
  await app.user.click(press("Call"));
  expect(screen.getByText("Type a title first")).toBeDefined();
  await app.user.keyboard("Anna{Alt>}2{/Alt}");
  await waitFor(async () => {
    expect(await tagsOn(app, "Anna")).toStrictEqual(["Call"]);
  });
  expect(await app.run(app.store.tasks)).toHaveLength(1);
});

test("switching board keeps the title, and shows that board's tags", async () => {
  const app = await openWithTags("Where: Errand");
  const work = await app.run(
    app.store.addBoard(NewBoardSchema.parse({ id: crypto.randomUUID(), title: "Work" })),
  );
  await app.run(app.store.changeBoard(work.id, { tagGroups: groups("Kind: Review") }));
  await app.open("/add");
  await app.user.type(await titleField(), "Read it");
  await app.user.click(press("Work"));
  await app.user.click(await screen.findByRole("button", { name: "Review" }));
  expect(screen.queryByRole("button", { name: "Errand" })).toBeNull();
  await waitFor(async () => {
    expect(await tagsOn(app, "Read it")).toStrictEqual(["Review"]);
    expect((await app.stored("Read it"))?.columnId).toBe(work.defaultColumnId);
  });
});

test("a task that couldn't be saved is kept, and can be sent again", async () => {
  const app = await openWithTags("Where: Errand");
  await app.open("/add");
  await app.user.type(await titleField(), "Milk");
  app.failWith("The disk is full");
  await app.user.click(press("Errand"));
  const unsaved = await screen.findByRole("region", { name: "Not saved" });
  expect(within(unsaved).getByText("Milk")).toBeDefined();

  app.failWith(null);
  await app.user.click(within(unsaved).getByRole("button", { name: "Try again" }));
  await waitFor(async () => {
    expect(await tagsOn(app, "Milk")).toStrictEqual(["Errand"]);
  });
  expect(screen.queryByRole("region", { name: "Not saved" })).toBeNull();
});

test("the last group adds, and the others are chosen first, one tag from each", async () => {
  const app = await openWithTags("Priority: High, Low; Where: Errand, Call");
  await app.open("/add");
  await app.user.type(await titleField(), "Milk");
  await app.user.click(press("High"));
  await app.user.click(press("Low"));
  expect(press("High").getAttribute("aria-pressed")).toBe("false");
  expect(press("Low").getAttribute("aria-pressed")).toBe("true");
  expect(await app.run(app.store.tasks)).toStrictEqual([]);
  await app.user.click(press("Errand"));
  expect(press("Low").getAttribute("aria-pressed")).toBe("false");
  await app.user.keyboard("Anna");
  await app.user.click(press("Call"));
  await waitFor(async () => {
    expect(await tagsOn(app, "Anna")).toStrictEqual(["Call"]);
  });
  expect(await tagsOn(app, "Milk")).toStrictEqual(["Low", "Errand"]);
});

test("tags are made in the settings, chosen in the composer, and stay on tasks when renamed", async () => {
  const app = await openApp();
  await app.addTask("Card");
  await app.open();
  await app.user.keyboard(",");
  await app.user.click(await screen.findByRole("button", { name: "Add tag group" }));
  await app.user.keyboard("Where{Tab}{Tab}");
  await app.user.type(screen.getByLabelText("Tag name"), "Errand");
  await app.user.click(press("Add tag"));
  await app.user.keyboard("Call{Alt>}{ArrowUp}{/Alt}{Enter}");
  const titles = async () => {
    const [board] = await app.run(app.store.boards);
    return board?.tagGroups.map(({ title, tags }) => [title, tags.map((tag) => tag.title)]);
  };
  await waitFor(async () => {
    expect(await titles()).toStrictEqual([["Where", ["Call", "Errand"]]]);
  });

  await app.user.click(press("Edit Card"));
  await app.user.click(await screen.findByLabelText("Where"));
  await app.user.click(await screen.findByRole("option", { name: "Errand" }));
  await app.user.click(press("Save"));
  await waitFor(async () => {
    expect(await tagsOn(app, "Card")).toStrictEqual(["Errand"]);
  });

  await app.user.click(press("Settings"));
  const tag = await screen.findByDisplayValue("Errand");
  await app.user.clear(tag);
  await app.user.type(tag, "Shop{Alt>}c{/Alt}");
  await app.user.click(await screen.findByRole("option", { name: /blue/u }));
  await screen.findByRole("button", { name: "Color of Shop: blue" });
  await app.user.click(press("Save"));
  await waitFor(() => {
    expect(card("Card").textContent).toContain("Shop");
  });
  expect(await tagsOn(app, "Card")).toStrictEqual(["Shop"]);
  const colors = (await app.run(app.store.boards))[0]?.tagGroups[0]?.tags.map(({ color }) => color);
  expect(colors).toStrictEqual(["gray", "blue"]);

  await app.user.click(press("Settings"));
  await app.user.click(await screen.findByRole("button", { name: "Remove Shop" }));
  await app.user.click(await screen.findByRole("button", { name: "Remove" }));
  await app.user.click(press("Save"));
  await waitFor(() => {
    expect(card("Card").textContent).not.toContain("Shop");
  });
  expect(await titles()).toStrictEqual([["Where", ["Call"]]]);
}, 10_000);
