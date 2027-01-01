import { byRank } from "@martins-monorepo/modo-model";
import type { Board, BoardId, Column, Task } from "@martins-monorepo/modo-model";

export type SearchGroup = { column: Column; label: string; tasks: readonly Task[] };

const normalize = (text: string) => text.toLocaleLowerCase();

export function searchTasks(
  query: string,
  currentId: BoardId,
  {
    boards,
    columns,
    tasks,
  }: {
    boards: readonly Board[];
    columns: readonly Column[];
    tasks: readonly Task[];
  },
): readonly SearchGroup[] {
  const words = normalize(query).split(/\s+/u).filter(Boolean);
  const matches = tasks.filter((task) => {
    const text = normalize(`${task.title}\n${task.notes}`);
    return words.every((word) => text.includes(word));
  });
  const current = boards.filter(({ id }) => id === currentId);
  const others = boards.filter(({ id }) => id !== currentId);
  return [...current, ...others].flatMap((board) =>
    byRank(columns.filter(({ boardId }) => boardId === board.id)).flatMap((column) => {
      const found = byRank(matches.filter(({ columnId }) => columnId === column.id));
      const label = board.id === currentId ? column.title : `${board.title} / ${column.title}`;
      return found.length === 0 ? [] : [{ column, label, tasks: found }];
    }),
  );
}
