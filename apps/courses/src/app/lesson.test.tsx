import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FLOW, openApp } from "./testing.tsx";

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
