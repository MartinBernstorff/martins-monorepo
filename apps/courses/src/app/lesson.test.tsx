import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { FLOW, openApp } from "./testing.tsx";

function selectedText() {
  const field = document.activeElement;
  return field instanceof HTMLTextAreaElement
    ? field.value.slice(field.selectionStart, field.selectionEnd)
    : "";
}

describe("a lesson", () => {
  it("reveals a scenario one decision at a time, by keyboard", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    expect(screen.queryByText("And now?")).toBeNull();
    await user.keyboard("2b");
    await user.keyboard("Peaks matter{Control>}{Enter}{/Control}");
    expect(screen.getByText("The room empties.")).toBeDefined();
    expect(screen.queryByText("The peak was the cue.")).toBeNull();
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(screen.queryByText("The peak was the cue.")).toBeNull();
    await user.click(screen.getByRole("heading", { name: "And now?" }));
    await user.keyboard("1{Control>}{Enter}{/Control}");
    expect(screen.getByText("The peak was the cue.")).toBeDefined();
    expect(screen.getByText("Because: Peaks matter")).toBeDefined();
  });

  it("shows one chapter at a time and keeps answers when going back", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    await user.keyboard("2{Control>}{Enter}{/Control}");
    await user.keyboard("{ArrowRight}");
    expect(await screen.findByRole("heading", { name: "Numbers" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Monday, 07:00" })).toBeNull();
    await user.keyboard("{ArrowLeft}");
    await screen.findByRole("heading", { name: "Monday, 07:00" });
    expect(screen.getByText("The room empties.")).toBeDefined();
  });

  it("accepts a number with separators, then moves the shortcuts to the next exercise", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    await user.keyboard("{ArrowRight}");
    await user.type(
      await screen.findByRole("textbox", { name: "Your prediction" }),
      "2.500{Enter}",
    );
    expect(screen.getByText("Correct.")).toBeDefined();
    await user.click(screen.getByRole("heading", { name: "Numbers" }));
    await user.keyboard("1");
    expect(screen.getByText("No room there. Have another look.")).toBeDefined();
    await user.keyboard("2");
    expect(screen.getByText("Plenty of room.")).toBeDefined();
  });

  it("copies each table in the open chapter as Markdown, by keyboard or click", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    await user.keyboard("c");
    expect(await screen.findByText("Copied")).toBeDefined();
    expect(await navigator.clipboard.readText()).toBe(
      "| Hour | Waiting |\n| --- | --- |\n| 07:00 | **40** |",
    );
    await user.keyboard("{ArrowRight}");
    await screen.findByRole("heading", { name: "Numbers" });
    await user.keyboard("{Shift>}C{/Shift}");
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe(
        "| Lift | Load |\n| --- | --- |\n| A | 4 |",
      );
    });
    const figure = within(screen.getByRole("figure"));
    await user.click(figure.getByRole("button", { name: /^Copy as Markdown/u }));
    await waitFor(async () => {
      expect(await navigator.clipboard.readText()).toBe(
        "| Room | People |\n| --- | --- |\n| Hall | **9** |",
      );
    });
  });

  it("copies a table over plain HTTP, where browsers have no clipboard API", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    Reflect.deleteProperty(navigator, "clipboard");
    const copied: string[] = [];
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: () => {
        copied.push(selectedText());
        return true;
      },
    });
    await user.keyboard("c");
    expect(await screen.findByText("Copied")).toBeDefined();
    expect(copied).toContain("| Hour | Waiting |\n| --- | --- |\n| 07:00 | **40** |");
    expect(document.querySelector("textarea[readonly]")).toBeNull();
    Reflect.deleteProperty(document, "execCommand");
  });

  it("says so when the table can't be copied", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("Denied"));
    await user.keyboard("c");
    expect(await screen.findByText("Couldn't copy")).toBeDefined();
  });

  it("draws an illustration and shows it on the first chapter only", async () => {
    const { user } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    expect(screen.queryByRole("img", { name: "Illustration of Kinds" })).toBeNull();
    await user.keyboard("i");
    const illustration = await screen.findByRole(
      "img",
      { name: "Illustration of Kinds" },
      { timeout: 8000 },
    );
    expect(illustration.getAttribute("src")).toBe("/api/courses/flow/topics/kinds/illustration");
    await user.keyboard("{ArrowRight}");
    await screen.findByRole("heading", { name: "Numbers" });
    expect(screen.queryByRole("img", { name: "Illustration of Kinds" })).toBeNull();
  }, 10_000);

  it("resumes at the saved chapter, finishes, and offers what it unlocked", async () => {
    const { user, store } = openApp("/flow/kinds");
    await screen.findByText("What do you do?");
    await user.keyboard("{ArrowRight}");
    await waitFor(async () => {
      const [topic] = await store.topics(FLOW);
      expect(topic?.chapter).toBe(1);
    });
    await user.keyboard("f");
    expect(await screen.findByRole("heading", { name: "Kinds is done" })).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Little's law" })).toBeDefined();
    await waitFor(async () => {
      const [topic] = await store.topics(FLOW);
      expect(topic).toMatchObject({ completed: true, chapter: 0 });
    });
  });
});
