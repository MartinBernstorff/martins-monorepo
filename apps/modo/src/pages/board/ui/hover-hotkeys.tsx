import type { Column, Task } from "@martins-monorepo/modo-model";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";

import { hoveredColumnId, hoveredTaskId } from "../lib/hovered.ts";
import type { ColumnActionId } from "./board-column.tsx";
import { TASK_HOTKEYS } from "./task-actions.ts";
import type { TaskActionId } from "./task-actions.ts";

type HoverHotkeysProps = {
  tasks: readonly Task[];
  columns: readonly Column[];
  focusedTask: Task | undefined;
  onTaskAction: (action: TaskActionId, task: Task) => void;
  onColumnAction: (action: ColumnActionId, column: Column) => void;
};

function useTaskHotkey(
  action: TaskActionId,
  target: () => Task | undefined,
  onTaskAction: HoverHotkeysProps["onTaskAction"],
) {
  useHotkey(
    TASK_HOTKEYS[action],
    () => {
      const task = target();
      if (task !== undefined) {
        onTaskAction(action, task);
      }
    },
    {
      enabled: () => target() !== undefined,
      ignoreInputs: false,
      requireReset: true,
      conflictBehavior: "allow",
    },
  );
}

function useColumnHotkey(
  hotkey: "Shift+E" | "Shift+D",
  target: () => Column | undefined,
  run: (column: Column) => void,
) {
  useHotkey(
    hotkey,
    () => {
      const column = target();
      if (column !== undefined) {
        run(column);
      }
    },
    {
      enabled: () => target() !== undefined,
      requireReset: true,
      conflictBehavior: "allow",
    },
  );
}

function Hotkeys({ tasks, columns, focusedTask, onTaskAction, onColumnAction }: HoverHotkeysProps) {
  const targetTask = () => {
    const id = hoveredTaskId();
    return focusedTask ?? tasks.find((task) => task.id === id);
  };
  const targetColumn = () => {
    const id = hoveredColumnId();
    return focusedTask === undefined ? columns.find((column) => column.id === id) : undefined;
  };
  useTaskHotkey("edit", targetTask, onTaskAction);
  useTaskHotkey("snooze", targetTask, onTaskAction);
  useTaskHotkey("toggleSnooze", targetTask, onTaskAction);
  useTaskHotkey("focus", targetTask, onTaskAction);
  useTaskHotkey("archive", targetTask, onTaskAction);
  useTaskHotkey("next", targetTask, onTaskAction);
  useTaskHotkey("previous", targetTask, onTaskAction);
  useTaskHotkey("delete", targetTask, onTaskAction);
  useColumnHotkey("Shift+E", targetColumn, (column) => {
    onColumnAction("edit", column);
  });
  useColumnHotkey(
    "Shift+D",
    () => (targetTask() === undefined ? targetColumn() : undefined),
    (column) => {
      onColumnAction("delete", column);
    },
  );
  return null;
}

export function HoverHotkeys(props: HoverHotkeysProps) {
  return (
    <HotkeysProvider scope="hovered">
      <Hotkeys {...props} />
    </HotkeysProvider>
  );
}
