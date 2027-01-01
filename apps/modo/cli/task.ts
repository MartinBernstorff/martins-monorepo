import {
  NewTaskSchema,
  TaskChangeSchema,
  TaskIdSchema,
  byRank,
  lastId,
} from "@martins-monorepo/modo-model";
import type { ColumnId, Task, TaskChange } from "@martins-monorepo/modo-model";
import { Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { fail, valid } from "./failure.ts";
import { currentDate, given, linkFrom, print, requireChange, snoozeFrom } from "./fields.ts";
import { boardOf, chooseBoard, chooseTagIds, findBoard, findColumn, findTask } from "./find.ts";
import { Modo, columnsOf, describeTask, snapshot } from "./modo.ts";
import type { Snapshot } from "./modo.ts";

const task = Argument.String("task").pipe(Argument.withDescription("Id or exact title"));
const board = Flag.String("board").pipe(
  Flag.withDescription("Title or id of the board"),
  Flag.optional,
);
const notes = Flag.String("notes").pipe(Flag.withDescription("Markdown"), Flag.optional);
const link = Flag.String("link").pipe(
  Flag.withDescription('What clicking the card opens; "" removes it'),
  Flag.optional,
);
const snooze = Flag.String("snooze").pipe(
  Flag.withDescription(
    'Hide it until then: "tomorrow", "monday 9am", "+3d", "2027-03-04 14:00"; "" wakes it',
  ),
  Flag.optional,
);

const tags = Flag.String("tags").pipe(
  Flag.withDescription('All its tags, at most one per group: "Errand, High"; "" for none'),
  Flag.optional,
);

const show = Effect.fnUntraced(function* (changed: Task) {
  yield* print(describeTask(yield* snapshot, changed, yield* currentDate));
});

const change = Effect.fnUntraced(function* ({ id }: Task, fields: TaskChange) {
  const { call } = yield* Modo;
  yield* show(yield* call(async (api) => await api.changeTask(id, fields)));
});

const atBottom = ({ tasks }: Snapshot, columnId: ColumnId, moving: Task) => ({
  columnId,
  afterTaskId: lastId(
    tasks.filter((other) => other.columnId === columnId && other.id !== moving.id),
  ),
});

const list = Command.make(
  "list",
  {
    board,
    column: Flag.String("column").pipe(
      Flag.withDescription("Only this column, by title or id"),
      Flag.optional,
    ),
    search: Flag.String("search").pipe(
      Flag.withDescription("Only tasks with this text in the title or notes"),
      Flag.optional,
    ),
    all: Flag.Boolean("all").pipe(
      Flag.withDescription("Also archived tasks"),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const boards = Option.isSome(flags.board)
      ? [yield* findBoard(all, flags.board.value)]
      : all.boards;
    const wanted = Option.map(flags.column, (title) => title.trim().toLowerCase());
    const columns = boards.flatMap((shown) =>
      columnsOf(all, shown).filter(({ id, title }) =>
        Option.isSome(wanted)
          ? id === wanted.value || title.toLowerCase() === wanted.value
          : flags.all || id !== shown.archiveColumnId,
      ),
    );
    if (columns.length === 0) {
      return yield* fail("There is no such column. See them with: modo board list");
    }
    const text = Option.getOrElse(flags.search, () => "").toLowerCase();
    const now = yield* currentDate;
    yield* print(
      columns
        .flatMap(({ id }) => byRank(all.tasks.filter(({ columnId }) => columnId === id)))
        .filter((found) => `${found.title}\n${found.notes}`.toLowerCase().includes(text))
        .map((found) => describeTask(all, found, now)),
    );
  }),
).pipe(Command.withDescription("Print tasks in board order, snoozed ones included"));

const add = Command.make(
  "add",
  {
    title: Argument.String("title"),
    board,
    column: Flag.String("column").pipe(
      Flag.withDescription("Title or id; otherwise the board's column for new tasks"),
      Flag.optional,
    ),
    notes,
    link,
    snooze,
    tags,
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const target = yield* chooseBoard(all, flags.board);
    const columnId = Option.isSome(flags.column)
      ? (yield* findColumn(all, target, flags.column.value)).id
      : target.defaultColumnId;
    const fields = yield* valid(NewTaskSchema, {
      id: TaskIdSchema.parse(crypto.randomUUID()),
      columnId,
      title: flags.title,
      notes: Option.getOrElse(flags.notes, () => ""),
      link: Option.getOrNull(linkFrom(flags.link)),
      snoozedUntil: Option.getOrNull(yield* snoozeFrom(flags.snooze)),
      tagIds: yield* chooseTagIds(
        target,
        Option.getOrElse(flags.tags, () => ""),
      ),
    });
    const { call } = yield* Modo;
    yield* show(yield* call(async (api) => await api.addTask(fields)));
  }),
).pipe(Command.withDescription("Create a task at the bottom of a column"));

const edit = Command.make(
  "edit",
  {
    task,
    title: Flag.String("title").pipe(Flag.optional),
    notes: notes.pipe(Flag.withDescription("Markdown; replaces all the notes")),
    link,
    snooze,
    tags,
    focus: Flag.Boolean("focus").pipe(
      Flag.withDescription("Show only this task on the screen, or stop with --no-focus"),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const found = yield* findTask(all, flags.task);
    const snoozedUntil = yield* snoozeFrom(flags.snooze);
    const tagIds = Option.isSome(flags.tags)
      ? yield* chooseTagIds(yield* boardOf(all, found), flags.tags.value)
      : undefined;
    const leavesFocus = Option.isSome(snoozedUntil) && snoozedUntil.value !== null;
    const fields = yield* valid(
      TaskChangeSchema,
      given({
        title: flags.title,
        notes: flags.notes,
        link: linkFrom(flags.link),
        snoozedUntil,
        tagIds,
        focused: leavesFocus ? false : flags.focus,
      }),
    );
    yield* requireChange(fields);
    yield* change(found, fields);
  }),
).pipe(Command.withDescription("Change only the given fields of a task"));

const move = Command.make(
  "move",
  {
    task,
    board,
    column: Flag.String("column").pipe(
      Flag.withDescription("Title or id; otherwise it stays in its column"),
      Flag.optional,
    ),
    after: Flag.String("after").pipe(
      Flag.withDescription("Put it below this task, by id or exact title"),
      Flag.optional,
    ),
    top: Flag.Boolean("top").pipe(
      Flag.withDescription("Put it at the top instead of the bottom"),
      Flag.withDefault(false),
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const found = yield* findTask(all, flags.task);
    if (Option.isSome(flags.after)) {
      if (flags.top || Option.isSome(flags.column) || Option.isSome(flags.board)) {
        return yield* fail("--after already says where. Leave out --top, --column and --board");
      }
      const { id: afterTaskId, columnId } = yield* findTask(all, flags.after.value);
      if (afterTaskId === found.id) {
        return yield* fail("A task can't go below itself");
      }
      return yield* change(found, { place: { columnId, afterTaskId } });
    }
    const current = yield* boardOf(all, found);
    const target = Option.isSome(flags.board) ? yield* findBoard(all, flags.board.value) : current;
    const wanted = Option.getOrElse(flags.column, () =>
      target.id === current.id ? found.columnId : target.defaultColumnId,
    );
    const column = yield* findColumn(all, target, wanted);
    const place = flags.top
      ? { columnId: column.id, afterTaskId: null }
      : atBottom(all, column.id, found);
    return yield* change(found, { place });
  }),
).pipe(Command.withDescription("Move a task to the bottom of a column, or elsewhere in it"));

const archive = Command.make(
  "archive",
  { task },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const found = yield* findTask(all, flags.task);
    const { archiveColumnId } = yield* boardOf(all, found);
    const isArchived = found.columnId === archiveColumnId;
    const place = isArchived ? {} : { place: atBottom(all, archiveColumnId, found) };
    yield* change(found, { focused: false, ...place });
  }),
).pipe(Command.withDescription("Archive a finished task"));

const remove = Command.make(
  "delete",
  { task },
  Effect.fnUntraced(function* (flags) {
    const found = yield* findTask(yield* snapshot, flags.task);
    const { call } = yield* Modo;
    yield* call(async (api) => {
      await api.deleteTask(found.id);
    });
    yield* print({
      deleted: found.id,
      title: found.title,
      undo: `modo task restore ${found.id}`,
    });
  }),
).pipe(Command.withDescription("Delete a task; prints how to undo it"));

const restore = Command.make(
  "restore",
  { id: Argument.String("id").pipe(Argument.withDescription("Id of the deleted task")) },
  Effect.fnUntraced(function* (flags) {
    const id = yield* valid(TaskIdSchema, flags.id);
    const { call } = yield* Modo;
    yield* show(yield* call(async (api) => await api.restoreTask(id)));
  }),
).pipe(Command.withDescription("Bring back a deleted task"));

export const taskCommand = Command.make("task").pipe(
  Command.withDescription("List, create and change tasks"),
  Command.withSubcommands([list, add, edit, move, archive, remove, restore]),
);
