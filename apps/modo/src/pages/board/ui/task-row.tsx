// oxlint-disable jsx-a11y/no-noninteractive-element-interactions -- native drag and drop; Tab moves cards by keyboard
import type { TagGroup, Task, UrlPattern } from "@martins-monorepo/modo-model";
import { cn } from "@martins-monorepo/ui-lib";
import { motion, useIsPresent } from "motion/react";
import type { DragEventHandler, Ref } from "react";

import { scrollIntoView } from "../lib/scroll-into-view.ts";
import type { TaskActionId } from "./task-actions.ts";
import { TaskCard } from "./task-card.tsx";

const FADE_SECONDS = 0.12;
const OUTLINED_CARD = "outline-2 outline-primary outline-offset-1";

export function TaskRow({
  ref,
  task,
  urlPattern,
  tagGroups,
  now,
  isDraggable,
  isDragged,
  isDropTarget,
  isOutlined,
  isSelected,
  isInstant,
  onDragStart,
  onDragEnd,
  onDragOver,
  onAction,
}: {
  ref?: Ref<HTMLLIElement>;
  task: Task;
  urlPattern: UrlPattern;
  tagGroups: readonly TagGroup[];
  now: Date;
  isDraggable: boolean;
  isDragged: boolean;
  isDropTarget: boolean;
  isOutlined: boolean;
  isSelected: boolean;
  isInstant: boolean;
  onDragStart: DragEventHandler;
  onDragEnd: DragEventHandler;
  onDragOver: DragEventHandler;
  onAction: (action: TaskActionId, task: Task) => void;
}) {
  const isPresent = useIsPresent();
  return (
    <motion.li
      ref={ref}
      initial={{ opacity: 0 }}
      animate={{ opacity: isDragged ? 0.4 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: isInstant ? 0 : FADE_SECONDS }}
      inert={!isPresent}
      aria-hidden={isPresent ? undefined : true}
      aria-current={isSelected ? "true" : undefined}
      data-task-id={isPresent ? task.id : undefined}
      className={cn(!isPresent && "pointer-events-none z-10")}
    >
      <div
        ref={isOutlined ? scrollIntoView : undefined}
        draggable={isDraggable}
        className={cn(
          "relative scroll-mb-80 py-1",
          isDropTarget &&
            "before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:rounded-full before:bg-ring",
        )}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragOver={onDragOver}
      >
        <TaskCard
          task={task}
          urlPattern={urlPattern}
          tagGroups={tagGroups}
          now={now}
          className={isOutlined ? OUTLINED_CARD : undefined}
          onAction={onAction}
        />
      </div>
    </motion.li>
  );
}
