import {
  ColumnChangeSchema,
  ColumnIdSchema,
  NewColumnSchema,
  lastId,
} from "@martins-monorepo/modo-model";
import { Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { fail, valid } from "./failure.ts";
import { given, print, requireChange } from "./fields.ts";
import { chooseBoard, findColumn, findColumnAnywhere } from "./find.ts";
import { Modo, columnsOf, describeBoard, snapshot } from "./modo.ts";
import type { Snapshot } from "./modo.ts";

const board = Flag.String("board").pipe(
  Flag.withDescription("Title or id of the board"),
  Flag.optional,
);
const column = Argument.String("column").pipe(Argument.withDescription("Title or id"));
const after = Flag.String("after").pipe(
  Flag.withDescription('Title or id of the column to its left; "" puts it first'),
  Flag.optional,
);

const findWithBoard = Effect.fnUntraced(function* (
  all: Snapshot,
  wanted: string,
  on: Option.Option<string>,
) {
  const found = yield* findColumnAnywhere(all, wanted, on);
  const owner = yield* chooseBoard(all, Option.some(found.boardId));
  return { found, owner };
});

const showBoard = Effect.fnUntraced(function* (id: string) {
  const all = yield* snapshot;
  yield* print(describeBoard(all, yield* chooseBoard(all, Option.some(id))));
});

const add = Command.make(
  "add",
  {
    title: Argument.String("title"),
    board,
    after: after.pipe(
      Flag.withDescription('Title or id of the column to its left; "" puts it first, default last'),
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const owner = yield* chooseBoard(all, flags.board);
    const left = Option.getOrElse(flags.after, () => lastId(columnsOf(all, owner)) ?? "");
    const fields = yield* valid(NewColumnSchema, {
      id: ColumnIdSchema.parse(crypto.randomUUID()),
      boardId: owner.id,
      title: flags.title,
      afterColumnId: left === "" ? null : (yield* findColumn(all, owner, left)).id,
    });
    const { call } = yield* Modo;
    yield* call(async (api) => await api.addColumn(fields));
    yield* showBoard(owner.id);
  }),
).pipe(Command.withDescription("Create a column; prints the board"));

const edit = Command.make(
  "edit",
  {
    column,
    board,
    title: Flag.String("title").pipe(Flag.optional),
    after,
    collapsed: Flag.Boolean("collapsed").pipe(
      Flag.withDescription("Shrink it to a strip, or open it with --no-collapsed"),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const { found, owner } = yield* findWithBoard(all, flags.column, flags.board);
    const left = Option.isSome(flags.after) && flags.after.value !== "" ? flags.after.value : null;
    const afterColumnId = left === null ? null : (yield* findColumn(all, owner, left)).id;
    if (afterColumnId === found.id) {
      return yield* fail("A column can't go after itself");
    }
    const fields = yield* valid(
      ColumnChangeSchema,
      given({
        title: flags.title,
        collapsed: flags.collapsed,
        afterColumnId: Option.map(flags.after, () => afterColumnId),
      }),
    );
    yield* requireChange(fields);
    const { call } = yield* Modo;
    yield* call(async (api) => await api.changeColumn(found.id, fields));
    return yield* showBoard(owner.id);
  }),
).pipe(Command.withDescription("Rename, move or collapse a column; prints the board"));

const remove = Command.make(
  "delete",
  {
    column,
    board,
    moveTasksTo: Flag.String("move-tasks-to").pipe(
      Flag.withDescription("Title or id of the column that gets its tasks"),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const { found, owner } = yield* findWithBoard(all, flags.column, flags.board);
    const moveTasksTo = Option.isSome(flags.moveTasksTo)
      ? (yield* findColumn(all, owner, flags.moveTasksTo.value)).id
      : null;
    if (moveTasksTo === null && all.tasks.some(({ columnId }) => columnId === found.id)) {
      return yield* fail("It has tasks. Say where they go with --move-tasks-to");
    }
    const { call } = yield* Modo;
    yield* call(async (api) => {
      await api.deleteColumn(found.id, { moveTasksTo });
    });
    return yield* showBoard(owner.id);
  }),
).pipe(Command.withDescription("Delete a column for good; prints the board"));

export const columnCommand = Command.make("column").pipe(
  Command.withDescription("Create, change and delete columns. See them with: modo board list"),
  Command.withSubcommands([add, edit, remove]),
);
