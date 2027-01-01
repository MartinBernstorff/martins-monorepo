import { byRank, isSnoozed, lastId } from "@martins-monorepo/modo-model";
import type { Board, BoardId, Column, ColumnId, Task, TaskId } from "@martins-monorepo/modo-model";
import {
  DestructiveActionDialog,
  HotkeyButton,
  cn,
  showActionToast,
} from "@martins-monorepo/ui-lib";
import { useLiveQuery } from "@tanstack/react-db";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Fragment, useRef, useState } from "react";

import type { BoardCollections } from "../api/collections.ts";
import { readLastBoard, rememberBoard } from "../lib/last-board.ts";
import { useNow } from "../lib/use-now.ts";
import type { BoardActions } from "../model/actions.ts";
import { matchesWords, searchWords } from "../model/search.ts";
import { NewBoardDialog, SettingsDialog } from "./board-dialogs.tsx";
import { BoardColumn, ColumnPlaceholder } from "./board-column.tsx";
import type { ColumnActionId, Drag } from "./board-column.tsx";
import { BoardHeader } from "./board-header.tsx";
import type { HeaderDialog } from "./board-header.tsx";
import { ColumnComposer } from "./column-composer.tsx";
import type { ColumnDraft } from "./column-composer.tsx";
import { DeleteColumnDialog } from "./column-dialogs.tsx";
import type { ComposerHandle, ComposerStart } from "./composer.tsx";
import { FocusOverlay } from "./focus-overlay.tsx";
import { HoverHotkeys } from "./hover-hotkeys.tsx";
import { SearchBar } from "./search-bar.tsx";
import type { Search } from "./search-bar.tsx";
import type { TaskActionId } from "./task-actions.ts";
import { TaskComposer } from "./task-composer.tsx";
import type { TaskDraft } from "./task-composer.tsx";

type OpenDialog =
  | { kind: "settings" | "board" }
  | ({ kind: "search" } & Search)
  | { kind: "deleteTask"; task: Task }
  | { kind: "deleteColumn"; column: Column };

type OpenComposer =
  | { kind: "newTask"; draft: TaskDraft }
  | { kind: "editTask"; id: TaskId; startAt: ComposerStart }
  | { kind: "newColumn"; draft: ColumnDraft }
  | { kind: "editColumn"; id: ColumnId };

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
  freshness,
  onOpenBoard,
}: Contents & {
  board: Board;
  actions: BoardActions;
  freshness: BoardCollections["freshness"];
  onOpenBoard: (id: BoardId) => void;
}) {
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [composer, setComposer] = useState<OpenComposer | null>(null);
  const [composerKey, setComposerKey] = useState(0);
  const composerRef = useRef<ComposerHandle>(null);
  const [showsSnoozed, setShowsSnoozed] = useState(false);
  const [drag, setDrag] = useState<Drag | null>(null);
  const now = useNow(tasks);

  const ownColumns = byRank(columns.filter(({ boardId }) => boardId === board.id));
  const ownIds = new Set(ownColumns.map(({ id }) => id));
  const ownTasks = tasks.filter(({ columnId }) => ownIds.has(columnId));
  const searchInputRef = useRef<HTMLInputElement>(null);
  const search = dialog?.kind === "search" ? dialog : null;
  const words = searchWords(search?.query ?? "");
  const isFiltering = words.length > 0;
  const matches = tasks.filter((task) => matchesWords(task, words));
  const shownColumns = ownColumns.map((column) => {
    const visibleTasks = byRank(
      matches.filter(
        (task) =>
          task.columnId === column.id && (isFiltering || showsSnoozed || !isSnoozed(task, now)),
      ),
    );
    const opensForMatches = isFiltering && visibleTasks.length > 0;
    return {
      column: opensForMatches ? { ...column, collapsed: false } : column,
      visibleTasks,
    };
  });
  const results = shownColumns.flatMap(({ column, visibleTasks }) =>
    column.collapsed ? [] : visibleTasks,
  );
  const selectedResult =
    search === null
      ? undefined
      : (results.find(({ id }) => id === search.selectedId) ??
        (isFiltering ? results[0] : undefined));
  const boardIds = new Set(boards.map(({ id }) => id));
  const otherColumnIds = new Set(
    columns
      .filter(({ boardId }) => boardId !== board.id && boardIds.has(boardId))
      .map(({ id }) => id),
  );
  const focusedTask = search === null ? tasks.find((task) => task.focused) : undefined;

  const editedTask =
    composer?.kind === "editTask" ? tasks.find(({ id }) => id === composer.id) : undefined;
  const editedColumn =
    composer?.kind === "editColumn" ? ownColumns.find(({ id }) => id === composer.id) : undefined;
  const taskDraft = composer?.kind === "newTask" ? composer.draft : null;
  const columnDraft = composer?.kind === "newColumn" ? composer.draft : null;
  const composing = {
    isOpen: editedTask !== undefined || taskDraft !== null,
    taskId: editedTask?.id ?? null,
    columnId: editedColumn?.id ?? null,
    draft: taskDraft,
  };

  const close = () => {
    setDialog(null);
  };
  const settle = () => composerRef.current?.settle() ?? true;
  const closeComposer = () => {
    setComposer(null);
  };
  const compose = (next: OpenComposer) => {
    if (settle()) {
      close();
      setComposer(next);
      setComposerKey(composerKey + 1);
    }
  };
  const composeTask = ({ id }: Task, startAt: ComposerStart) => {
    if (editedTask?.id === id) {
      composerRef.current?.refocus(startAt);
    } else {
      compose({ kind: "editTask", id, startAt });
    }
  };
  const openSearch = () => {
    if (search !== null) {
      searchInputRef.current?.focus();
    } else if (settle()) {
      closeComposer();
      setDialog({ kind: "search", query: "", selectedId: null });
    }
  };
  const focusFromSearch = (task: Task) => {
    close();
    if (!task.focused) {
      actions.toggleFocus(task);
    }
  };
  const openBoard = (id: BoardId) => {
    if (settle()) {
      onOpenBoard(id);
    }
  };
  const open = (kind: HeaderDialog) => {
    if (kind === "task") {
      compose({ kind: "newTask", draft: { title: "", columnId: board.defaultColumnId } });
    } else if (kind === "column") {
      compose({ kind: "newColumn", draft: { title: "", afterColumnId: lastId(ownColumns) } });
    } else {
      setDialog({ kind });
    }
  };
  const onTaskAction = (action: TaskActionId, task: Task) => {
    const run: Record<TaskActionId, () => void> = {
      edit: () => {
        composeTask(task, "title");
      },
      snooze: () => {
        composeTask(task, "snooze");
      },
      toggleSnooze: () => {
        actions.toggleSnooze(task);
      },
      focus: () => {
        if (search === null) {
          actions.toggleFocus(task);
        } else {
          focusFromSearch(task);
        }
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
      if (editedColumn?.id === column.id) {
        composerRef.current?.refocus("title");
      } else {
        compose({ kind: "editColumn", id: column.id });
      }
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
        freshness={freshness}
        onToggleSnoozed={() => {
          setShowsSnoozed(!showsSnoozed);
        }}
        onOpen={open}
        onSearch={openSearch}
        onOpenBoard={openBoard}
      />
      <main
        className={cn(
          "flex flex-1 flex-col md:min-h-0 md:flex-row md:overflow-x-auto",
          (composer !== null || search !== null) && "max-md:pb-80",
        )}
      >
        {columnDraft?.afterColumnId === null ? (
          <ColumnPlaceholder title={columnDraft.title} />
        ) : undefined}
        {shownColumns.map(({ column, visibleTasks }) => (
          <Fragment key={column.id}>
            <BoardColumn
              column={column}
              tasks={ownTasks}
              visibleTasks={visibleTasks}
              isSearching={search !== null}
              selectedId={selectedResult?.id}
              urlPattern={board.urlPattern}
              now={now}
              drag={drag}
              composing={composing}
              canDelete={canDelete(column)}
              onDrag={setDrag}
              onDrop={(task, { columnId, afterTaskId }) => {
                actions.moveTask(task, columnId, afterTaskId);
              }}
              onTaskAction={onTaskAction}
              onColumnAction={onColumnAction}
            />
            {columnDraft?.afterColumnId === column.id ? (
              <ColumnPlaceholder title={columnDraft.title} />
            ) : undefined}
          </Fragment>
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

      {taskDraft !== null || editedTask !== undefined ? (
        <TaskComposer
          key={composerKey}
          ref={composerRef}
          task={editedTask ?? null}
          startAt={composer?.kind === "editTask" ? composer.startAt : "title"}
          boards={boards}
          columns={byRank(columns)}
          defaultColumnId={board.defaultColumnId}
          onClose={closeComposer}
          onDraft={(draft) => {
            if (taskDraft !== null) {
              setComposer({ kind: "newTask", draft });
            }
          }}
          onCreate={actions.addTask}
          onEdit={(fields) => {
            if (editedTask !== undefined) {
              actions.editTask(editedTask, fields);
            }
          }}
        />
      ) : undefined}
      {columnDraft !== null || editedColumn !== undefined ? (
        <ColumnComposer
          key={composerKey}
          ref={composerRef}
          column={editedColumn ?? null}
          columns={ownColumns}
          onClose={closeComposer}
          onDraft={(draft) => {
            if (columnDraft !== null) {
              setComposer({ kind: "newColumn", draft });
            }
          }}
          onSave={(title, afterColumnId) => {
            if (editedColumn === undefined) {
              void actions.addColumn(board.id, title, afterColumnId);
            } else {
              actions.editColumn(editedColumn, title, afterColumnId);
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
                openBoard(id);
              }
            })();
          }}
        />
      ) : undefined}
      {search === null ? undefined : (
        <SearchBar
          search={search}
          isFiltering={isFiltering}
          results={results}
          selected={selectedResult}
          otherBoardsCount={matches.filter(({ columnId }) => otherColumnIds.has(columnId)).length}
          inputRef={searchInputRef}
          onSearch={(next) => {
            setDialog({ kind: "search", ...next });
          }}
          onClose={close}
          onEdit={(task) => {
            onTaskAction("edit", task);
          }}
          onFocus={focusFromSearch}
          onDelete={(task) => {
            onTaskAction("delete", task);
          }}
        />
      )}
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
  return (
    <LoadedBoard
      key={board.id}
      board={board}
      boards={boards.data}
      columns={columns.data}
      tasks={tasks.data}
      actions={actions}
      freshness={collections.freshness}
      onOpenBoard={(id) => {
        rememberBoard(id);
        onOpenBoard(id);
      }}
    />
  );
}
