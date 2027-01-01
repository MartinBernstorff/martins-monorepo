// oxlint-disable jsx-a11y/no-noninteractive-element-interactions -- native drag and drop; Tab moves cards by keyboard
import { idBefore } from "@martins-monorepo/modo-model";
import type { Column, Place, Task, TaskId, UrlPattern } from "@martins-monorepo/modo-model";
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

export type Drag = { task: Task; over: Place | null };
export type ColumnActionId = "edit" | "delete" | "toggle";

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
  urlPattern,
  now,
  drag,
  canDelete,
  onDrag,
  onDrop,
  onTaskAction,
  onColumnAction,
}: {
  column: Column;
  tasks: readonly Task[];
  visibleTasks: readonly Task[];
  urlPattern: UrlPattern;
  now: Date;
  drag: Drag | null;
  canDelete: boolean;
  onDrag: (drag: Drag | null) => void;
  onDrop: (task: Task, place: Place) => void;
  onTaskAction: (action: TaskActionId, task: Task) => void;
  onColumnAction: (action: ColumnActionId, column: Column) => void;
}) {
  const isMobile = useIsMobile();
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
          className="flex flex-col px-2 pb-3 md:min-h-0 md:flex-1 md:overflow-y-auto"
        >
          {visibleTasks.map((task) => (
            <li
              key={task.id}
              data-task-id={task.id}
              draggable={!isMobile}
              className={cn(
                "relative py-1",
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
              <TaskCard task={task} urlPattern={urlPattern} now={now} onAction={onTaskAction} />
            </li>
          ))}
          <li
            aria-hidden="true"
            className={cn("h-0.5 shrink-0 rounded-full", isAtEnd && "bg-ring")}
          />
        </ul>
      )}
    </section>
  );
}
