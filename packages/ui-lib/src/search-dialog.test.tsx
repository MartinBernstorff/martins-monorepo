import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { expect, test } from "vitest";

import { HotkeyButton, SearchDialog } from "./index.ts";

const FRUITS = [{ key: "apple" }, { key: "banana" }, { key: "blueberry" }];

function FruitSearch() {
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("nothing");
  const [left, setLeft] = useState(false);
  return (
    <>
      <output aria-label="Picked">{picked}</output>
      <output aria-label="Left the page">{String(left)}</output>
      <HotkeyButton
        hotkey="Escape"
        onClick={() => {
          setLeft(true);
        }}
      >
        Leave
      </HotkeyButton>
      <SearchDialog
        open={open}
        onOpenChange={setOpen}
        title="Search fruit"
        placeholder="Search…"
        query={query}
        onQueryChange={setQuery}
        items={FRUITS.filter(({ key }) => key.includes(query))}
        onPick={({ key }) => {
          setPicked(key);
        }}
        status="Fruit"
      >
        {({ key }) => key}
      </SearchDialog>
    </>
  );
}

test("the arrow keys move through the results and Enter picks one", async () => {
  const user = userEvent.setup();
  render(<FruitSearch />);

  await user.type(await screen.findByRole("combobox"), "b{ArrowDown}{Enter}");

  expect(screen.getByLabelText("Picked").textContent).toBe("blueberry");
});

test("Escape closes the search without pressing the page's own Escape button", async () => {
  const user = userEvent.setup();
  render(<FruitSearch />);

  await user.type(await screen.findByRole("combobox"), "b{Escape}");

  expect(screen.getByLabelText("Left the page").textContent).toBe("false");
});
