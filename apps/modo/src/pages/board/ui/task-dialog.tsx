import {
  TaskLinkSchema,
  TaskNotesSchema,
  TaskTitleSchema,
  isSnoozed,
  toSnoozedUntil,
  withScheme,
} from "@martins-monorepo/modo-model";
import type { Board, Column, ColumnId, Task } from "@martins-monorepo/modo-model";
import { Input, SelectCombobox, Textarea } from "@martins-monorepo/ui-lib";
import { useRef, useState } from "react";

import type { TaskFields } from "../model/actions.ts";
import { formatSnooze, parseSnoozeText, snoozeText } from "../model/snooze-time.ts";
import { Field } from "./field.tsx";
import { FormDialog } from "./form-dialog.tsx";

const SNOOZE_SUGGESTION = "+1d 8am";

function readSnooze(text: string, initialText: string, task: Task | null, now: Date) {
  if (text.trim() === initialText) {
    return { value: task?.snoozedUntil ?? null, isValid: true };
  }
  if (text.trim() === "") {
    return { value: task === null ? null : toSnoozedUntil(now), isValid: true };
  }
  const value = parseSnoozeText(text, now);
  return { value, isValid: value !== null };
}

export function TaskDialog({
  task,
  startAt,
  boards,
  columns,
  defaultColumnId,
  onSave,
  onClose,
}: {
  task: Task | null;
  startAt: "title" | "snooze";
  boards: readonly Board[];
  columns: readonly Column[];
  defaultColumnId: ColumnId;
  onSave: (fields: TaskFields) => void;
  onClose: () => void;
}) {
  const [now] = useState(() => new Date());
  const initialSnooze =
    task !== null && task.snoozedUntil !== null && isSnoozed(task, now)
      ? snoozeText(task.snoozedUntil)
      : "";
  const [title, setTitle] = useState<string>(task?.title ?? "");
  const [link, setLink] = useState<string>(task?.link ?? "");
  const [notes, setNotes] = useState<string>(task?.notes ?? "");
  const [columnId, setColumnId] = useState(task?.columnId ?? defaultColumnId);
  const [snooze, setSnooze] = useState(startAt === "snooze" ? SNOOZE_SUGGESTION : initialSnooze);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const snoozeRef = useRef<HTMLInputElement>(null);

  const options = boards.flatMap((board) => {
    const group = boards.length > 1 ? { group: board.title } : {};
    const own = columns.filter(({ boardId }) => boardId === board.id);
    return own.map(({ id, title: label }) => Object.assign({ value: id, label }, group));
  });
  const parsedTitle = TaskTitleSchema.safeParse(title);
  const parsedLink = TaskLinkSchema.nullable().safeParse(withScheme(link) || null);
  const parsedSnooze = readSnooze(snooze, initialSnooze, task, now);

  return (
    <FormDialog
      title={task === null ? "New task" : "Edit task"}
      submitLabel={task === null ? "Create" : "Save"}
      initialFocus={startAt === "snooze" ? snoozeRef : titleRef}
      onClose={onClose}
      onSubmit={() => {
        setIsSubmitted(true);
        if (parsedTitle.success && parsedLink.success && parsedSnooze.isValid) {
          onSave({
            title: parsedTitle.data,
            link: parsedLink.data,
            notes: TaskNotesSchema.parse(notes),
            snoozedUntil: parsedSnooze.value,
            columnId,
          });
          onClose();
        }
      }}
    >
      <Field
        label="Title"
        problem={isSubmitted && !parsedTitle.success ? "Give the task a title" : undefined}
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
      <Field
        label="Link"
        problem={
          isSubmitted && !parsedLink.success ? "This is not a link that can be opened" : undefined
        }
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            inputMode="url"
            placeholder="https://…"
            value={link}
            onChange={(event) => {
              setLink(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label="Column">
        {(control) => (
          <SelectCombobox
            {...control}
            value={columnId}
            onValueChange={setColumnId}
            options={options}
          />
        )}
      </Field>
      <Field
        label="Snooze until"
        problem={parsedSnooze.isValid ? undefined : "Not a date. Try “monday 9am” or “+1d 8am”"}
        hint={
          snooze.trim() === "" || parsedSnooze.value === null
            ? "Not snoozed"
            : formatSnooze(parsedSnooze.value, now)
        }
      >
        {(control) => (
          <Input
            {...control}
            ref={snoozeRef}
            autoComplete="off"
            placeholder="monday 9am, +1d 8am…"
            value={snooze}
            onFocus={(event) => {
              event.currentTarget.select();
            }}
            onChange={(event) => {
              setSnooze(event.target.value);
            }}
          />
        )}
      </Field>
      <Field label="Notes" hint="Markdown. Enter adds a line, Ctrl/Cmd+Enter saves">
        {(control) => (
          <Textarea
            {...control}
            className="min-h-28"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />
        )}
      </Field>
    </FormDialog>
  );
}
