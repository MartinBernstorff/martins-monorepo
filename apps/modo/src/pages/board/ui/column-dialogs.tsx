import type { Column, ColumnId } from "@martins-monorepo/modo-model";
import { DestructiveActionDialog, SelectCombobox } from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";

import { Field } from "./field.tsx";
import { FormDialog } from "./form-dialog.tsx";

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
