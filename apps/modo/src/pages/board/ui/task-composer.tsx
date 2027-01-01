import {
  TaskLinkSchema,
  TaskNotesSchema,
  TaskTitleSchema,
  chooseInGroup,
  isSnoozed,
  tagsOf,
  toSnoozedUntil,
  withScheme,
} from "@martins-monorepo/modo-model";
import type { Board, Column, ColumnId, TagId, Task } from "@martins-monorepo/modo-model";
import { Input, SelectCombobox, Textarea, cn } from "@martins-monorepo/ui-lib";
import { useState } from "react";
import type { Ref } from "react";

import type { TaskFields } from "../model/actions.ts";
import { formatSnooze, parseSnoozeText, snoozeText } from "../model/snooze-time.ts";
import { Composer } from "./composer.tsx";
import type { ComposerHandle, ComposerStart } from "./composer.tsx";
import { TagDot } from "./tag-colors.tsx";

const SNOOZE_SUGGESTION = "+1d 8am";
const SNOOZE_PROBLEM = "Not a date. Try “monday 9am” or “+1d 8am”";

const NO_TAG = "";

export type TaskDraft = { title: string; columnId: ColumnId };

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

export function TaskComposer({
  ref,
  task,
  startAt,
  boards,
  columns,
  defaultColumnId,
  onDraft,
  onCreate,
  onEdit,
  onClose,
}: {
  ref: Ref<ComposerHandle>;
  task: Task | null;
  startAt: ComposerStart;
  boards: readonly Board[];
  columns: readonly Column[];
  defaultColumnId: ColumnId;
  onDraft: (draft: TaskDraft) => void;
  onCreate: (fields: TaskFields) => void;
  onEdit: (fields: Partial<TaskFields>) => void;
  onClose: () => void;
}) {
  const [now] = useState(() => new Date());
  const [initial] = useState(() => ({
    title: String(task?.title ?? ""),
    link: String(task?.link ?? ""),
    notes: String(task?.notes ?? ""),
    snooze:
      task !== null && task.snoozedUntil !== null && isSnoozed(task, now)
        ? snoozeText(task.snoozedUntil)
        : "",
  }));
  const suggestedSnooze = startAt === "snooze" ? SNOOZE_SUGGESTION : initial.snooze;
  const [title, setTitle] = useState(initial.title);
  const [link, setLink] = useState(initial.link);
  const [notes, setNotes] = useState(initial.notes);
  const [snooze, setSnooze] = useState(suggestedSnooze);
  const [chosenColumnId, setChosenColumnId] = useState<ColumnId | null>(null);
  const columnId = chosenColumnId ?? task?.columnId ?? defaultColumnId;

  const [initialTagIds] = useState<readonly TagId[]>(task?.tagIds ?? []);
  const [tagIds, setTagIds] = useState(initialTagIds);
  const ownerId = columns.find(({ id }) => id === columnId)?.boardId;
  const groups = boards.find(({ id }) => id === ownerId)?.tagGroups ?? [];

  const options = boards.flatMap((board) => {
    const group = boards.length > 1 ? { group: board.title } : {};
    const own = columns.filter(({ boardId }) => boardId === board.id);
    return own.map(({ id, title: label }) => Object.assign({ value: id, label }, group));
  });
  const parsedTitle = TaskTitleSchema.safeParse(title);
  const parsedLink = TaskLinkSchema.nullable().safeParse(withScheme(link) || null);
  const parsedSnooze = readSnooze(snooze, initial.snooze, task, now);

  const titleProblem = parsedTitle.success ? undefined : "Give the task a title";
  const linkProblem = parsedLink.success ? undefined : "This is not a link that can be opened";
  const snoozeProblem = parsedSnooze.isValid ? undefined : SNOOZE_PROBLEM;
  const snoozeHint =
    snooze.trim() === "" || parsedSnooze.value === null
      ? undefined
      : `Snoozed until ${formatSnooze(parsedSnooze.value, now)}`;

  const save = () => {
    if (!parsedTitle.success || !parsedLink.success) {
      return;
    }
    const fields = {
      title: parsedTitle.data,
      link: parsedLink.data,
      notes: TaskNotesSchema.parse(notes),
      snoozedUntil: parsedSnooze.value,
      tagIds: [...tagIds],
      columnId,
    };
    if (task === null) {
      onCreate(fields);
      return;
    }
    onEdit({
      ...(title === initial.title ? {} : { title: fields.title }),
      ...(link === initial.link ? {} : { link: fields.link }),
      ...(notes === initial.notes ? {} : { notes: fields.notes }),
      ...(snooze.trim() === initial.snooze ? {} : { snoozedUntil: fields.snoozedUntil }),
      ...(tagIds === initialTagIds ? {} : { tagIds: fields.tagIds }),
      ...(chosenColumnId === null ? {} : { columnId }),
    });
  };

  return (
    <Composer
      ref={ref}
      label={task === null ? "New task" : "Edit task"}
      submitLabel={task === null ? "Create" : "Save"}
      startAt={startAt}
      isTouched={
        title !== initial.title ||
        link !== initial.link ||
        notes !== initial.notes ||
        snooze !== suggestedSnooze ||
        tagIds !== initialTagIds ||
        chosenColumnId !== null
      }
      problem={titleProblem ?? snoozeProblem ?? linkProblem}
      hint={snoozeProblem ?? snoozeHint}
      onSave={save}
      onClose={onClose}
    >
      {(fields) => (
        <>
          <Input
            ref={fields.title}
            aria-label="Title"
            aria-describedby={fields.message}
            size="lg"
            className="font-medium sm:text-base"
            autoComplete="off"
            placeholder="Title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              onDraft({ title: event.target.value, columnId });
            }}
          />
          <div className={cn("grid gap-2", groups.length > 0 ? "grid-cols-2" : "grid-cols-3")}>
            <Input
              ref={fields.snooze}
              aria-label="Snooze until"
              aria-describedby={fields.message}
              aria-invalid={snoozeProblem === undefined ? undefined : true}
              autoComplete="off"
              placeholder="Snooze until"
              value={snooze}
              onFocus={(event) => {
                event.currentTarget.select();
              }}
              onChange={(event) => {
                setSnooze(event.target.value);
              }}
            />
            <Input
              aria-label="Link"
              aria-describedby={fields.message}
              autoComplete="off"
              inputMode="url"
              placeholder="Link"
              value={link}
              onChange={(event) => {
                setLink(event.target.value);
              }}
            />
            <SelectCombobox
              aria-label="Column"
              value={columnId}
              onValueChange={(id) => {
                setChosenColumnId(id);
                onDraft({ title, columnId: id });
              }}
              options={options}
            />
            {groups.map((group) => (
              <SelectCombobox<TagId | typeof NO_TAG>
                key={group.id}
                aria-label={group.title}
                value={tagsOf([group], tagIds)[0]?.id ?? NO_TAG}
                onValueChange={(id) => {
                  setTagIds(chooseInGroup(group, tagIds, id === NO_TAG ? null : id));
                }}
                options={[
                  { value: NO_TAG, label: `${group.title}: none` },
                  ...group.tags.map((tag) => ({
                    value: tag.id,
                    label: tag.title,
                    leading: <TagDot color={tag.color} />,
                  })),
                ]}
              />
            ))}
          </div>
          <Textarea
            aria-label="Notes"
            className="min-h-16 *:max-h-48"
            placeholder="Notes"
            value={notes}
            onChange={(event) => {
              setNotes(event.target.value);
            }}
          />
        </>
      )}
    </Composer>
  );
}
