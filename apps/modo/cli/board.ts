import {
  BoardChangeSchema,
  BoardIdSchema,
  NewBoardSchema,
  TAG_COLORS,
  tagGroupsFromText,
} from "@martins-monorepo/modo-model";
import type { Board } from "@martins-monorepo/modo-model";
import { Effect, Option } from "effect";
import { Argument, Command, Flag } from "effect/cli";

import { fail, valid } from "./failure.ts";
import { given, print, requireChange } from "./fields.ts";
import { chooseBoard, chooseTag, findBoard, findColumn } from "./find.ts";
import { Modo, describeBoard, snapshot } from "./modo.ts";
import type { Snapshot } from "./modo.ts";

const show = Effect.fnUntraced(function* (board: Board) {
  yield* print(describeBoard(yield* snapshot, board));
});

const columnId = Effect.fnUntraced(function* (
  all: Snapshot,
  board: Board,
  wanted: Option.Option<string>,
) {
  return Option.isSome(wanted)
    ? Option.some((yield* findColumn(all, board, wanted.value)).id)
    : Option.none();
});

const list = Command.make(
  "list",
  {},
  Effect.fnUntraced(function* () {
    const all = yield* snapshot;
    yield* print(all.boards.map((board) => describeBoard(all, board)));
  }),
).pipe(Command.withDescription("Print every board with its settings and columns"));

const add = Command.make(
  "add",
  { title: Argument.String("title") },
  Effect.fnUntraced(function* ({ title }) {
    const id = BoardIdSchema.parse(crypto.randomUUID());
    const fields = yield* valid(NewBoardSchema, { id, title });
    const { call } = yield* Modo;
    yield* show(yield* call(async (api) => await api.addBoard(fields)));
  }),
).pipe(Command.withDescription("Create a board with the columns To do, Doing and Archive"));

const edit = Command.make(
  "edit",
  {
    board: Argument.String("board").pipe(Argument.withDescription("Title or id")),
    title: Flag.String("title").pipe(Flag.optional),
    urlPattern: Flag.String("url-pattern").pipe(
      Flag.withDescription(
        'What a task without a link opens; may hold {id}, {title} and {filename}; "" for nothing',
      ),
      Flag.optional,
    ),
    newTasksColumn: Flag.String("new-tasks-column").pipe(
      Flag.withDescription("Title or id of the column where new tasks go"),
      Flag.optional,
    ),
    archiveColumn: Flag.String("archive-column").pipe(
      Flag.withDescription("Title or id of the column where archived tasks go"),
      Flag.optional,
    ),
    tags: Flag.String("tags").pipe(
      Flag.withDescription(
        'All its tags, in groups of which a task has at most one; a tag left out disappears from its tasks: "Where: Errand, Call; Priority: High, Low"; "" for none',
      ),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const all = yield* snapshot;
    const board = yield* findBoard(all, flags.board);
    const tagGroups = Option.map(flags.tags, (text) => tagGroupsFromText(text, board.tagGroups));
    if (Option.isSome(tagGroups) && tagGroups.value === null) {
      return yield* fail('Write groups as "Where: Errand, Call; Priority: High", each tag once');
    }
    const fields = yield* valid(
      BoardChangeSchema,
      given({
        title: flags.title,
        urlPattern: flags.urlPattern,
        defaultColumnId: yield* columnId(all, board, flags.newTasksColumn),
        archiveColumnId: yield* columnId(all, board, flags.archiveColumn),
        tagGroups,
      }),
    );
    yield* requireChange(fields);
    const { call } = yield* Modo;
    return yield* show(yield* call(async (api) => await api.changeBoard(board.id, fields)));
  }),
).pipe(Command.withDescription("Change a board's settings"));

const editTag = Command.make(
  "edit-tag",
  {
    tag: Argument.String("tag").pipe(Argument.withDescription("Title or id")),
    board: Flag.String("board").pipe(
      Flag.withDescription("Title or id of the board"),
      Flag.optional,
    ),
    title: Flag.String("title").pipe(Flag.optional),
    color: Flag.String("color").pipe(
      Flag.withDescription(`One of ${TAG_COLORS.join(", ")}`),
      Flag.optional,
    ),
  },
  Effect.fnUntraced(function* (flags) {
    const board = yield* chooseBoard(yield* snapshot, flags.board);
    const { id } = yield* chooseTag(board, flags.tag);
    const changes = given({ title: flags.title, color: flags.color });
    yield* requireChange(changes);
    const tagGroups = board.tagGroups.map((group) => ({
      ...group,
      tags: group.tags.map((tag) => (tag.id === id ? { ...tag, ...changes } : tag)),
    }));
    const fields = yield* valid(BoardChangeSchema, { tagGroups });
    const { call } = yield* Modo;
    yield* show(yield* call(async (api) => await api.changeBoard(board.id, fields)));
  }),
).pipe(Command.withDescription("Rename or color a tag; its tasks keep it"));

export const boardCommand = Command.make("board").pipe(
  Command.withDescription("List and create boards, and change their settings"),
  Command.withSubcommands([list, add, edit, editTag]),
);
