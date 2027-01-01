// oxlint-disable jsx-a11y/no-noninteractive-element-interactions -- native drag and drop; Tab moves cards by keyboard
import { idBefore } from "@martins-monorepo/modo-model";
import type {
  Column,
  ColumnId,
  Place,
  Task,
  TaskId,
  UrlPattern,
} from "@martins-monorepo/modo-model";
import {
  Badge,
  Button,
  ContextMenu,
  ContextMenuTrigger,
  HotkeyContextMenuItem,
  HotkeyContextMenuPopup,
  cn,
  useIsMobile,
} from "@martins-monorepo/ui-lib";
import { ChevronsLeftRightIcon, ChevronsRightLeftIcon, PencilIcon } from "lucide-react";
import type { DragEvent } from "react";

import { cardsIn } from "../model/history.ts";
import { TaskCard } from "./task-card.tsx";
import type { TaskActionId } from "./task-actions.ts";
import type { TaskDraft } from "./task-composer.tsx";

const OUTLINED_CARD = "outline-2 outline-primary outline-offset-1";

export type Composing = {
  isOpen: boolean;
  taskId: TaskId | null;
  columnId: ColumnId | null;
  draft: TaskDraft | null;
};
export type Drag = { task: Task; over: Place | null };
export type ColumnActionId = "edit" | "delete" | "toggle";

const scrollIntoView = (element: HTMLElement | null) => {
  element?.scrollIntoView({ block: "nearest", inline: "nearest" });
};

export function ColumnPlaceholder({ title }: { title: string }) {
  return (
    <div
      ref={scrollIntoView}
      aria-hidden="true"
      className="shrink-0 border-2 border-ring border-dashed p-3 font-semibold text-muted-foreground text-sm max-md:scroll-mb-64 md:w-48"
    >
      {title.trim() === "" ? "New column" : title}
    </div>
  );
}

function ColumnHeader({
  column,
  count,
  canDelete,
  onAction,
}: {
  column: Column;
  count: number;
  canDelete: boolean;
  onAction: (action: ColumnActionId, column: Column) => void;
}) {
  const Icon = column.collapsed ? ChevronsLeftRightIcon : ChevronsRightLeftIcon;
  return (
    <ContextMenu>
      <ContextMenuTrigger
        className={cn(
          "flex shrink-0 items-center gap-1 p-2",
          column.collapsed && "md:h-full md:flex-col md:px-1",
        )}
      >
        <h2 className={cn("min-w-0 flex-1", column.collapsed && "md:flex md:min-h-0")}>
          <button
            type="button"
            aria-expanded={!column.collapsed}
            className={cn(
              "flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left font-semibold text-sm hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring",
              column.collapsed &&
                "md:justify-start md:px-1.5 md:py-2 md:[writing-mode:vertical-rl]",
            )}
            onClick={() => {
              onAction("toggle", column);
            }}
          >
            <span className="truncate">{column.title}</span>
            <Badge variant="secondary" className="[writing-mode:horizontal-tb]">
              {count}
            </Badge>
            <Icon
              aria-hidden="true"
              className={cn("size-3.5 shrink-0 opacity-40", !column.collapsed && "ms-auto")}
            />
          </button>
        </h2>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={`Edit the column ${column.title}`}
          className="hidden pointer-coarse:inline-flex"
          onClick={() => {
            onAction("edit", column);
          }}
        >
          <PencilIcon />
        </Button>
      </ContextMenuTrigger>
      <HotkeyContextMenuPopup aria-label={column.title} className="w-52">
        <HotkeyContextMenuItem
          hotkey="Shift+E"
          onClick={() => {
            onAction("edit", column);
          }}
        >
          Edit column
        </HotkeyContextMenuItem>
        <HotkeyContextMenuItem
          hotkey="Shift+D"
          variant="destructive"
          disabled={!canDelete}
          onClick={() => {
            onAction("delete", column);
          }}
        >
          Delete column
        </HotkeyContextMenuItem>
      </HotkeyContextMenuPopup>
    </ContextMenu>
  );
}

export function BoardColumn({
  column,
  tasks,
  visibleTasks,
  isSearching,
  selectedId,
  urlPattern,
  now,
  drag,
  composing,
  canDelete,
  onDrag,
  onDrop,
  onTaskAction,
  onColumnAction,
}: {
  column: Column;
  tasks: readonly Task[];
  visibleTasks: readonly Task[];
  isSearching: boolean;
  selectedId: TaskId | undefined;
  urlPattern: UrlPattern;
  now: Date;
  drag: Drag | null;
  composing: Composing;
  canDelete: boolean;
  onDrag: (drag: Drag | null) => void;
  onDrop: (task: Task, place: Place) => void;
  onTaskAction: (action: TaskActionId, task: Task) => void;
  onColumnAction: (action: ColumnActionId, column: Column) => void;
}) {
  const isMobile = useIsMobile();
  const isOutlined = ({ id }: Task) => id === composing.taskId || id === selectedId;
  const others = cardsIn(tasks, column.id, drag?.task.id ?? null);
  const shown = visibleTasks.filter(({ id }) => id !== drag?.task.id);
  const isOver = drag?.over?.columnId === column.id;
  const overId = isOver ? drag.over?.afterTaskId : undefined;
  const before = isOver ? shown.find((task) => idBefore(others, task.rank) === overId) : undefined;
  const isAtEnd = isOver && before === undefined;

  const dragOver = (event: DragEvent, afterTaskId: TaskId | null) => {
    if (drag === null) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!isOver || overId !== afterTaskId) {
      onDrag({ task: drag.task, over: { columnId: column.id, afterTaskId } });
    }
  };
  const bottomId = others.length === 0 ? null : (shown.at(-1)?.id ?? others.at(-1)?.id ?? null);

  return (
    <section
      aria-label={column.title}
      data-column-id={column.id}
      className={cn(
        "flex shrink-0 flex-col border-b md:min-h-0 md:border-r md:border-b-0",
        column.collapsed ? "md:w-12" : "md:min-w-64 md:flex-1",
        isOver && "bg-accent",
        composing.columnId === column.id && "outline-2 outline-primary -outline-offset-2",
      )}
      onDragOver={(event) => {
        dragOver(event, bottomId);
      }}
      onDrop={(event) => {
        if (drag?.over !== null && drag?.over !== undefined) {
          event.preventDefault();
          onDrop(drag.task, drag.over);
          onDrag(null);
        }
      }}
    >
      <ColumnHeader
        column={column}
        count={visibleTasks.length}
        canDelete={canDelete}
        onAction={onColumnAction}
      />
      {column.collapsed ? undefined : (
        <ul
          aria-label={`Tasks in ${column.title}`}
          className={cn(
            "flex flex-col px-2 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto",
            (composing.isOpen || isSearching) && "md:pb-80",
          )}
        >
          {visibleTasks.map((task) => (
            <li
              key={task.id}
              ref={isOutlined(task) ? scrollIntoView : undefined}
              aria-current={task.id === selectedId ? "true" : undefined}
              data-task-id={task.id}
              draggable={!isMobile}
              className={cn(
                "relative scroll-mb-80 py-1",
                drag?.task.id === task.id && "opacity-40",
                before?.id === task.id &&
                  "before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:rounded-full before:bg-ring",
              )}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", task.title);
                onDrag({ task, over: null });
              }}
              onDragEnd={() => {
                onDrag(null);
              }}
              onDragOver={(event) => {
                if (drag?.task.id === task.id) {
                  return;
                }
                const { top, height } = event.currentTarget.getBoundingClientRect();
                const isUpperHalf = event.clientY < top + height / 2;
                dragOver(event, isUpperHalf ? idBefore(others, task.rank) : task.id);
              }}
            >
              <TaskCard
                task={task}
                urlPattern={urlPattern}
                now={now}
                className={isOutlined(task) ? OUTLINED_CARD : undefined}
                onAction={onTaskAction}
              />
            </li>
          ))}
          {composing.draft?.columnId === column.id ? (
            <li
              key={`draft-${column.id}`}
              ref={scrollIntoView}
              aria-hidden="true"
              className="wrap-anywhere my-1 scroll-mb-80 rounded-lg border border-ring border-dashed p-3 text-muted-foreground text-sm"
            >
              {composing.draft.title.trim() === "" ? "New task" : composing.draft.title}
            </li>
          ) : undefined}
          <li
            aria-hidden="true"
            className={cn("h-0.5 shrink-0 rounded-full", isAtEnd && "bg-ring")}
          />
        </ul>
      )}
    </section>
  );
}
