import type { Board, BoardId, Column, Task } from "@martins-monorepo/modo-model";
import { HotkeyButton } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";
import { useState } from "react";
import type { ReactNode } from "react";

import type { BoardCollections } from "../api/collections.ts";
import { readLastBoard } from "../lib/last-board.ts";

export type BoardContents = {
  board: Board;
  boards: readonly Board[];
  columns: readonly Column[];
  tasks: readonly Task[];
};

export function WithBoard({
  collections,
  boardId,
  children,
}: {
  collections: BoardCollections;
  boardId: BoardId | undefined;
  children: (contents: BoardContents) => ReactNode;
}) {
  const [lastBoardId] = useState(readLastBoard);
  const boards = useLiveQuery({
    query: (q) => q.from({ board: collections.boards }).orderBy(({ board }) => board.title),
  });
  const columns = useLiveQuery({ query: (q) => q.from({ column: collections.columns }) });
  const tasks = useLiveQuery({ query: (q) => q.from({ task: collections.tasks }) });
  const queries = [boards, columns, tasks];

  if (queries.some(({ isLoadingError }) => isLoadingError)) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3 p-6">
        <p>Couldn’t load your board. Check that you are on the tailnet, then try again.</p>
        <HotkeyButton variant="outline" hotkey="R" onClick={() => void collections.refetch()}>
          Try again
        </HotkeyButton>
      </div>
    );
  }

  const wantedId = boardId ?? lastBoardId;
  const board = boards.data.find(({ id }) => id === wantedId) ?? boards.data[0];
  if (board === undefined || queries.some(({ isLoading }) => isLoading)) {
    return <p className="p-6 text-muted-foreground">Loading…</p>;
  }
  return children({ board, boards: boards.data, columns: columns.data, tasks: tasks.data });
}
