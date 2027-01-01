import { ColumnTitleSchema, idBefore, lastId } from "@martins-monorepo/modo-model";
import type { Column, ColumnId, ColumnTitle } from "@martins-monorepo/modo-model";
import { DestructiveActionDialog, Input, SelectCombobox } from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";

import { Field } from "./field.tsx";
import { FormDialog } from "./form-dialog.tsx";

const FIRST = "first";

export function ColumnDialog({
  column,
  columns,
  onSave,
  onClose,
}: {
  column: Column | null;
  columns: readonly Column[];
  onSave: (title: ColumnTitle, afterColumnId: ColumnId | null) => void;
  onClose: () => void;
}) {
  const others = columns.filter(({ id }) => id !== column?.id);
  const [title, setTitle] = useState<string>(column?.title ?? "");
  const [afterId, setAfterId] = useState<ColumnId | typeof FIRST>(
    (column === null ? lastId(others) : idBefore(others, column.rank)) ?? FIRST,
  );
  const [isSubmitted, setIsSubmitted] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const parsedTitle = ColumnTitleSchema.safeParse(title);

  return (
    <FormDialog
      title={column === null ? "New column" : "Edit column"}
      submitLabel={column === null ? "Create" : "Save"}
      initialFocus={titleRef}
      onClose={onClose}
      onSubmit={() => {
        setIsSubmitted(true);
        if (parsedTitle.success) {
          onSave(parsedTitle.data, afterId === FIRST ? null : afterId);
          onClose();
        }
      }}
    >
      <Field
        label="Title"
        problem={isSubmitted && !parsedTitle.success ? "Give the column a title" : undefined}
      >
        {(control) => (
          <Input
            {...control}
            ref={titleRef}
            autoComplete="off"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label="Place">
        {(control) => (
          <SelectCombobox
            {...control}
            value={afterId}
            onValueChange={setAfterId}
            options={[
              { value: FIRST, label: "First" },
              ...others.map((other) => ({ value: other.id, label: `After ${other.title}` })),
            ]}
          />
        )}
      </Field>
    </FormDialog>
  );
}

export function DeleteColumnDialog({
  column,
  columns,
  taskCount,
  defaultColumnId,
  onDelete,
  onClose,
}: {
  column: Column;
  columns: readonly Column[];
  taskCount: number;
  defaultColumnId: ColumnId;
  onDelete: (moveTasksTo: ColumnId | null) => void;
  onClose: () => void;
}) {
  const [targetId, setTargetId] = useState(defaultColumnId);
  const targetRef = useRef<HTMLInputElement>(null);

  if (taskCount === 0) {
    return (
      <DestructiveActionDialog
        open
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            onClose();
          }
        }}
        confirmTitle={`Delete the column “${column.title}”?`}
        confirmDescription="It has no tasks. This can’t be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          onDelete(null);
        }}
      />
    );
  }
  return (
    <FormDialog
      title={`Delete the column “${column.title}”?`}
      submitLabel="Delete"
      isDestructive
      initialFocus={targetRef}
      onClose={onClose}
      onSubmit={() => {
        onDelete(targetId);
        onClose();
      }}
    >
      <p className="text-muted-foreground text-sm">
        This can’t be undone. Its tasks are kept, in the column you choose.
      </p>
      <Field label={taskCount === 1 ? "Move its task to" : `Move its ${taskCount} tasks to`}>
        {(control) => (
          <SelectCombobox
            {...control}
            ref={targetRef}
            value={targetId}
            onValueChange={setTargetId}
            options={columns
              .filter(({ id }) => id !== column.id)
              .map((other) => ({ value: other.id, label: other.title }))}
          />
        )}
      </Field>
    </FormDialog>
  );
}
