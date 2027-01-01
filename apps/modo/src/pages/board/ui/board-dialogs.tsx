import { BoardTitleSchema, TagGroupsSchema, UrlPatternSchema } from "@martins-monorepo/modo-model";
import type { Board, BoardChange, BoardTitle, Column } from "@martins-monorepo/modo-model";
import { DestructiveActionButton, Input, SelectCombobox } from "@martins-monorepo/ui-lib";
import { useId, useRef, useState } from "react";

import { Field } from "./field.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { TagGroupsEditor } from "./tag-groups-editor.tsx";
import type { TagGroupDraft } from "./tag-groups-editor.tsx";

export function NewBoardDialog({
  onSave,
  onClose,
}: {
  onSave: (title: BoardTitle) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState("");
  const [isSubmitted, setIsSubmitted] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const parsed = BoardTitleSchema.safeParse(title);
  return (
    <FormDialog
      title="New board"
      submitLabel="Create"
      initialFocus={titleRef}
      onClose={onClose}
      onSubmit={() => {
        setIsSubmitted(true);
        if (parsed.success) {
          onSave(parsed.data);
          onClose();
        }
      }}
    >
      <Field
        label="Title"
        problem={isSubmitted && !parsed.success ? "Give the board a title" : undefined}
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
    </FormDialog>
  );
}

export function SettingsDialog({
  board,
  columns,
  isOnlyBoard,
  onSave,
  onDelete,
  onClose,
}: {
  board: Board;
  columns: readonly Column[];
  isOnlyBoard: boolean;
  onSave: (change: BoardChange) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState<string>(board.title);
  const [urlPattern, setUrlPattern] = useState<string>(board.urlPattern);
  const [tagDrafts, setTagDrafts] = useState<readonly TagGroupDraft[]>(board.tagGroups);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const tagsId = useId();
  const [defaultColumnId, setDefaultColumnId] = useState(board.defaultColumnId);
  const [archiveColumnId, setArchiveColumnId] = useState(board.archiveColumnId);
  const titleRef = useRef<HTMLInputElement>(null);
  const parsedTitle = BoardTitleSchema.safeParse(title);
  const parsedPattern = UrlPatternSchema.safeParse(urlPattern);
  const tagGroups = TagGroupsSchema.safeParse(tagDrafts);
  const isSameColumn = defaultColumnId === archiveColumnId;
  const options = columns.map((column) => ({ value: column.id, label: column.title }));

  return (
    <FormDialog
      title="Board settings"
      submitLabel="Save"
      initialFocus={titleRef}
      onClose={onClose}
      onSubmit={() => {
        setIsSubmitted(true);
        if (parsedTitle.success && parsedPattern.success && tagGroups.success && !isSameColumn) {
          onSave({
            title: parsedTitle.data,
            urlPattern: parsedPattern.data,
            defaultColumnId,
            archiveColumnId,
            tagGroups: tagGroups.data,
          });
          onClose();
        }
      }}
      extraAction={
        <DestructiveActionButton
          type="button"
          variant="destructive-ghost"
          hotkey="Mod+Shift+Backspace"
          disabled={isOnlyBoard}
          confirmTitle={`Delete the board “${board.title}”?`}
          confirmDescription="Its columns and tasks disappear with it. This can’t be undone in the app."
          confirmLabel="Delete board"
          onConfirm={() => {
            onDelete();
            onClose();
          }}
        >
          Delete board
        </DestructiveActionButton>
      }
    >
      <Field label="Title" problem={parsedTitle.success ? undefined : "Give the board a title"}>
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
        label="Open tasks without a link at"
        problem={parsedPattern.success ? undefined : "This is not a link that can be opened"}
        hint="{id}, {title} and {filename} are filled in from the task. Empty: clicking edits the task"
      >
        {(control) => (
          <Input
            {...control}
            autoComplete="off"
            placeholder="obsidian://adv-uri?vault=Notes&uid={id}&filepath={filename}.md"
            value={urlPattern}
            onChange={(event) => {
              setUrlPattern(event.target.value);
            }}
          />
        )}
      </Field>
      <section aria-labelledby={tagsId} className="flex flex-col gap-1">
        <h3 id={tagsId} className="font-medium text-sm">
          Tags
        </h3>
        <p className="text-muted-foreground text-xs">
          A task gets at most one tag from each group. In quick add, tapping a tag in the last group
          adds the task.
        </p>
        <TagGroupsEditor saved={board.tagGroups} groups={tagDrafts} onChange={setTagDrafts} />
        <p aria-live="polite" className="min-h-4 text-destructive-foreground text-xs">
          {isSubmitted && !tagGroups.success
            ? "Give each group a tag, and everything its own name, without , ; or :"
            : undefined}
        </p>
      </section>
      <Field label="Column for new tasks">
        {(control) => (
          <SelectCombobox
            {...control}
            value={defaultColumnId}
            onValueChange={setDefaultColumnId}
            options={options}
          />
        )}
      </Field>
      <Field
        label="Archive"
        problem={isSameColumn ? "Choose another column than the one for new tasks" : undefined}
      >
        {(control) => (
          <SelectCombobox
            {...control}
            value={archiveColumnId}
            onValueChange={setArchiveColumnId}
            options={options}
          />
        )}
      </Field>
    </FormDialog>
  );
}
