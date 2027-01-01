import { byRank, isSnoozed } from "@martins-monorepo/modo-model";
import type { Board, BoardId, Column, Task } from "@martins-monorepo/modo-model";
import { DestructiveActionDialog, HotkeyButton, showActionToast } from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useState } from "react";

import type { BoardCollections } from "../api/collections.ts";
import { readLastBoard, rememberBoard } from "../lib/last-board.ts";
import { useNow } from "../lib/use-now.ts";
import type { BoardActions } from "../model/actions.ts";
import { NewBoardDialog, SettingsDialog } from "./board-dialogs.tsx";
import { BoardColumn } from "./board-column.tsx";
import type { ColumnActionId, Drag } from "./board-column.tsx";
import { BoardHeader } from "./board-header.tsx";
import type { HeaderDialog } from "./board-header.tsx";
import { ColumnDialog, DeleteColumnDialog } from "./column-dialogs.tsx";
import { FocusOverlay } from "./focus-overlay.tsx";
import { HoverHotkeys } from "./hover-hotkeys.tsx";
import { SearchDialog } from "./search-dialog.tsx";
import { TaskDialog } from "./task-dialog.tsx";
import type { TaskActionId } from "./task-actions.ts";

type OpenDialog =
  | { kind: "search" | "settings" | "board" }
  | { kind: "task"; task: Task | null; startAt: "title" | "snooze" }
  | { kind: "deleteTask"; task: Task }
  | { kind: "column"; column: Column | null }
  | { kind: "deleteColumn"; column: Column };

type Contents = {
  boards: readonly Board[];
  columns: readonly Column[];
  tasks: readonly Task[];
};

function LoadedBoard({
  board,
  boards,
  columns,
  tasks,
  actions,
  onOpenBoard,
}: Contents & { board: Board; actions: BoardActions; onOpenBoard: (id: BoardId) => void }) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [showsSnoozed, setShowsSnoozed] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = useNow(tasks);

  const ownColumns = byRank(columns.filter(({ boardId }) => boardId === board.id));
  const ownIds = new Set(ownColumns.map(({ id }) => id));
  const ownTasks = tasks.filter(({ columnId }) => ownIds.has(columnId));
  const focusedTask = tasks.find((task) => task.focused);

  const close = () => {
    setDialog(null);
  };
  const open = (kind: HeaderDialog) => {
    if (kind === "task") {
      setDialog({ kind, task: null, startAt: "title" });
    } else if (kind === "column") {
      setDialog({ kind, column: null });
    } else {
      setDialog({ kind });
    }
  };
  const onTaskAction = (action: TaskActionId, task: Task) => {
    const run: Record<TaskActionId, () => void> = {
      edit: () => {
        setDialog({ kind: "task", task, startAt: "title" });
      },
      snooze: () => {
        setDialog({ kind: "task", task, startAt: "snooze" });
      },
      toggleSnooze: () => {
        actions.toggleSnooze(task);
      },
      focus: () => {
        actions.toggleFocus(task);
      },
      archive: () => {
        actions.archiveTask(task);
      },
      next: () => {
        actions.moveTaskSideways(task, 1);
      },
      previous: () => {
        actions.moveTaskSideways(task, -1);
      },
      delete: () => {
        setDialog({ kind: "deleteTask", task });
      },
    };
    run[action]();
  };
  const canDelete = ({ id }: Column) =>
    id !== board.defaultColumnId && id !== board.archiveColumnId;
  const onColumnAction = (action: ColumnActionId, column: Column) => {
    if (action === "toggle") {
      void actions.toggleCollapsed(column);
    } else if (action === "edit") {
      setDialog({ kind: "column", column });
    } else if (canDelete(column)) {
      setDialog({ kind: "deleteColumn", column });
    } else {
      showActionToast({
        title: "New tasks or archived tasks go here. Choose another column in the settings first",
      });
    }
  };

  useHotkey("Mod+Z", actions.undo);
  useHotkey("Mod+Shift+Z", actions.redo);

  return (
    <>
      <title>{`${board.title} · Modo`}</title>
      <HoverHotkeys
        tasks={tasks}
        columns={ownColumns}
        focusedTask={focusedTask}
        onTaskAction={onTaskAction}
        onColumnAction={onColumnAction}
      />
      <BoardHeader
        board={board}
        boards={boards}
        snoozedCount={ownTasks.filter((task) => isSnoozed(task, now)).length}
        showsSnoozed={showsSnoozed}
        onToggleSnoozed={() => {
          setShowsSnoozed(!showsSnoozed);
        }}
        onOpen={open}
        onOpenBoard={onOpenBoard}
      />
      <main className="flex flex-1 flex-col md:min-h-0 md:flex-row md:overflow-x-auto">
        {ownColumns.map((column) => (
          <BoardColumn
            key={column.id}
            column={column}
            tasks={ownTasks}
            visibleTasks={byRank(
              ownTasks.filter(
                (task) => task.columnId === column.id && (showsSnoozed || !isSnoozed(task, now)),
              ),
            )}
            urlPattern={board.urlPattern}
            now={now}
            drag={drag}
            canDelete={canDelete(column)}
            onDrag={setDrag}
            onDrop={(task, { columnId, afterTaskId }) => {
              actions.moveTask(task, columnId, afterTaskId);
            }}
            onTaskAction={onTaskAction}
            onColumnAction={onColumnAction}
          />
        ))}
      </main>

      {focusedTask === undefined ? undefined : (
        <FocusOverlay
          task={focusedTask}
          urlPattern={board.urlPattern}
          now={now}
          onTaskAction={onTaskAction}
        />
      )}

      {dialog?.kind === "task" ? (
        <TaskDialog
          key={dialog.task?.id ?? "new"}
          task={dialog.task}
          startAt={dialog.startAt}
          boards={boards}
          columns={byRank(columns)}
          defaultColumnId={board.defaultColumnId}
          onClose={close}
          onSave={(fields) => {
            if (dialog.task === null) {
              actions.addTask(fields);
            } else {
              actions.editTask(dialog.task, fields);
            }
          }}
        />
      ) : undefined}
      {dialog?.kind === "deleteTask" ? (
        <DestructiveActionDialog
          open
          onOpenChange={close}
          confirmTitle={`Delete “${dialog.task.title}”?`}
          confirmDescription="You can undo this until you reload the page."
          confirmLabel="Delete"
          onConfirm={() => {
            actions.deleteTask(dialog.task);
          }}
        />
      ) : undefined}
      {dialog?.kind === "column" ? (
        <ColumnDialog
          column={dialog.column}
          columns={ownColumns}
          onClose={close}
          onSave={(title, afterColumnId) => {
            if (dialog.column === null) {
              void actions.addColumn(board.id, title, afterColumnId);
            } else {
              actions.editColumn(dialog.column, title, afterColumnId);
            }
          }}
        />
      ) : undefined}
      {dialog?.kind === "deleteColumn" ? (
        <DeleteColumnDialog
          column={dialog.column}
          columns={ownColumns}
          taskCount={ownTasks.filter(({ columnId }) => columnId === dialog.column.id).length}
          defaultColumnId={board.defaultColumnId}
          onClose={close}
          onDelete={(moveTasksTo) => {
            void actions.deleteColumn(dialog.column, moveTasksTo);
          }}
        />
      ) : undefined}
      {dialog?.kind === "settings" ? (
        <SettingsDialog
          board={board}
          columns={ownColumns}
          isOnlyBoard={boards.length === 1}
          onClose={close}
          onSave={(change) => {
            void actions.editBoard(board.id, change);
          }}
          onDelete={() => {
            void actions.deleteBoard(board.id);
          }}
        />
      ) : undefined}
      {dialog?.kind === "board" ? (
        <NewBoardDialog
          onClose={close}
          onSave={(title) => {
            void (async () => {
              const id = await actions.addBoard(title);
              if (id !== null) {
                onOpenBoard(id);
              }
            })();
          }}
        />
      ) : undefined}
      {dialog?.kind === "search" ? (
        <SearchDialog
          boards={boards}
          columns={columns}
          tasks={tasks}
          currentId={board.id}
          now={now}
          onClose={close}
          onEdit={(task) => {
            setDialog({ kind: "task", task, startAt: "title" });
          }}
          onFocus={(task) => {
            close();
            if (!task.focused) {
              actions.toggleFocus(task);
            }
          }}
          onDelete={(task) => {
            setDialog({ kind: "deleteTask", task });
          }}
        />
      ) : undefined}
    </>
  );
}

export function BoardPage({
  collections,
  actions,
  boardId,
  onOpenBoard,
}: {
  collections: BoardCollections;
  actions: BoardActions;
  boardId: BoardId | undefined;
  onOpenBoard: (id: BoardId) => void;
}) {
  const [lastId] = useState(readLastBoard);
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

  const wantedId = boardId ?? lastId;
  const board = boards.data.find(({ id }) => id === wantedId) ?? boards.data[0];
  if (board === undefined || queries.some(({ isLoading }) => isLoading)) {
    return <p className="p-6 text-muted-foreground">Loading…</p>;
  }
  return (
    <LoadedBoard
      key={board.id}
      board={board}
      boards={boards.data}
      columns={columns.data}
      tasks={tasks.data}
      actions={actions}
      onOpenBoard={(id) => {
        rememberBoard(id);
        onOpenBoard(id);
      }}
    />
  );
}
