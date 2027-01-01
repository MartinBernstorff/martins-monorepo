import type { Board, Column, Task } from "@martins-monorepo/modo-model";
import { findTag, tagGroupsToText, tagTexts } from "@martins-monorepo/modo-model";
import { Effect, Option } from "effect";

import { fail } from "./failure.ts";
import type { CommandFailure } from "./failure.ts";
import { columnsOf } from "./modo.ts";
import type { Snapshot } from "./modo.ts";

type Named = { readonly id: string; readonly title: string };

const list = (items: readonly Named[]) =>
  items.map(({ id, title }) => `  ${id}  ${title}`).join("\n");

function findOne<T extends Named>(
  kind: string,
  items: readonly T[],
  wanted: string,
  hint: string,
): Effect.Effect<T, CommandFailure> {
  const name = wanted.trim().toLowerCase();
  const byId = items.filter(({ id }) => id === name);
  const matches =
    byId.length > 0 ? byId : items.filter(({ title }) => title.toLowerCase() === name);
  const [match, ...others] = matches;
  if (match === undefined) {
    return fail(`There is no ${kind} "${wanted}". ${hint}`);
  }
  return others.length === 0
    ? Effect.succeed(match)
    : fail(`Several match "${wanted}". Use an id:\n${list(matches)}`);
}

export const findTask = ({ tasks }: Snapshot, wanted: string) =>
  findOne<Task>("task", tasks, wanted, "Find it with: modo task list --all --search <text>");

export const findBoard = ({ boards }: Snapshot, wanted: string) =>
  findOne<Board>("board", boards, wanted, `The boards are:\n${list(boards)}`);

export const chooseBoard = (all: Snapshot, wanted: Option.Option<string>) => {
  if (Option.isSome(wanted)) {
    return findBoard(all, wanted.value);
  }
  const [only, ...others] = all.boards;
  return only !== undefined && others.length === 0
    ? Effect.succeed(only)
    : fail(`Choose one with --board. The boards are:\n${list(all.boards)}`);
};

export const findColumn = (all: Snapshot, board: Board, wanted: string) => {
  const columns = columnsOf(all, board);
  return findOne<Column>(
    "column",
    columns,
    wanted,
    `The columns of ${board.title} are:\n${list(columns)}`,
  );
};

export const chooseTag = Effect.fnUntraced(function* ({ title, tagGroups }: Board, wanted: string) {
  const tag = findTag(tagGroups, wanted);
  return (
    tag ??
    (yield* fail(`${title} has no tag "${wanted}". Its tags are:\n${tagGroupsToText(tagGroups)}`))
  );
});

export const chooseTagIds = (board: Board, wanted: string) =>
  Effect.forEach(tagTexts(wanted), (text) =>
    chooseTag(board, text).pipe(Effect.map(({ id }) => id)),
  );

export const findColumnAnywhere = (all: Snapshot, wanted: string, board: Option.Option<string>) =>
  Option.isSome(board)
    ? findBoard(all, board.value).pipe(Effect.flatMap((found) => findColumn(all, found, wanted)))
    : findOne<Column>("column", all.columns, wanted, "See them with: modo board list");

export const boardOf = ({ boards, columns }: Snapshot, { columnId }: Task) => {
  const boardId = columns.find(({ id }) => id === columnId)?.boardId;
  const board = boards.find(({ id }) => id === boardId);
  return board === undefined ? fail("The board of this task is gone") : Effect.succeed(board);
};
