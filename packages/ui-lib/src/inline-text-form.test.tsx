import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { InlineTextForm } from "./components/inline-text-form.tsx";

function Form({ submitText }: { submitText: string }) {
  return (
    <>
      <InlineTextForm
        label="Name"
        initialValue="Food"
        problem={vi.fn<() => undefined>()}
        submitLabel={() => submitText}
        onSubmit={vi.fn<() => void>()}
      />
      <input aria-label="Other" />
    </>
  );
}

test("takes focus when it appears, but not again when it re-renders", () => {
  const { rerender } = render(<Form submitText="Rename" />);
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name" }));

  const other = screen.getByRole("textbox", { name: "Other" });
  other.focus();
  rerender(<Form submitText="Merge" />);
  expect(screen.getByRole("button", { name: /^Merge/u })).toBeDefined();
  expect(document.activeElement).toBe(other);
});
