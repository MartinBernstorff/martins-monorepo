import { ColumnTitleSchema, idBefore, lastId } from "@martins-monorepo/modo-model";
import type { Column, ColumnId, ColumnTitle } from "@martins-monorepo/modo-model";
import { Input, SelectCombobox } from "@martins-monorepo/ui-lib";
import { useState } from "react";
import type { Ref } from "react";

import { Composer } from "./composer.tsx";
import type { ComposerHandle } from "./composer.tsx";

const FIRST = "first";

export type ColumnDraft = { title: string; afterColumnId: ColumnId | null };

export function ColumnComposer({
  ref,
  column,
  columns,
  onDraft,
  onSave,
  onClose,
}: {
  ref: Ref<ComposerHandle>;
  column: Column | null;
  columns: readonly Column[];
  onDraft: (draft: ColumnDraft) => void;
  onSave: (title: ColumnTitle, afterColumnId: ColumnId | null) => void;
  onClose: () => void;
}) {
  const others = columns.filter(({ id }) => id !== column?.id);
  const [initialTitle] = useState(String(column?.title ?? ""));
  const [title, setTitle] = useState(initialTitle);
  const [chosenPlace, setChosenPlace] = useState<ColumnId | typeof FIRST | null>(null);
  const place =
    chosenPlace ?? (column === null ? lastId(others) : idBefore(others, column.rank)) ?? FIRST;
  const parsedTitle = ColumnTitleSchema.safeParse(title);
  const afterColumnId = place === FIRST ? null : place;

  return (
    <Composer
      ref={ref}
      label={column === null ? "New column" : "Edit column"}
      submitLabel={column === null ? "Create" : "Save"}
      startAt="title"
      isTouched={title !== initialTitle || chosenPlace !== null}
      problem={parsedTitle.success ? undefined : "Give the column a title"}
      onSave={() => {
        if (parsedTitle.success) {
          onSave(parsedTitle.data, afterColumnId);
        }
      }}
      onClose={onClose}
    >
      {(fields) => (
        <div className="grid grid-cols-[2fr_1fr] gap-2">
          <Input
            ref={fields.title}
            aria-label="Title"
            aria-describedby={fields.message}
            autoComplete="off"
            placeholder="Title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              onDraft({ title: event.target.value, afterColumnId });
            }}
          />
          <SelectCombobox
            aria-label="Place"
            value={place}
            onValueChange={(next) => {
              setChosenPlace(next);
              onDraft({ title, afterColumnId: next === FIRST ? null : next });
            }}
            options={[
              { value: FIRST, label: "First" },
              ...others.map((other) => ({ value: other.id, label: `After ${other.title}` })),
            ]}
          />
        </div>
      )}
    </Composer>
  );
}
