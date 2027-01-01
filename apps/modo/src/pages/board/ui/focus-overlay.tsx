import type { TagGroup, Task, UrlPattern } from "@martins-monorepo/modo-model";
import { HotkeyButton } from "@martins-monorepo/ui-lib";
import { useHotkey } from "@tanstack/react-hotkeys";

import { TaskCard } from "./task-card.tsx";
import type { TaskActionId } from "./task-actions.ts";

export function FocusOverlay({
  task,
  urlPattern,
  tagGroups,
  now,
  onTaskAction,
}: {
  task: Task;
  urlPattern: UrlPattern;
  tagGroups: readonly TagGroup[];
  now: Date;
  onTaskAction: (action: TaskActionId, task: Task) => void;
}) {
  const leave = () => {
    onTaskAction("focus", task);
  };
  useHotkey("F", leave, { requireReset: true });
  return (
    <section
      aria-label="Focused task"
      className="dark fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-black/92 p-4 text-foreground"
    >
      <div data-task-id={task.id} className="w-full max-w-lg">
        <TaskCard
          task={task}
          urlPattern={urlPattern}
          tagGroups={tagGroups}
          now={now}
          className="bg-neutral-900 p-6 text-lg"
          onAction={onTaskAction}
        />
      </div>
      <HotkeyButton variant="ghost" hotkey="Escape" onClick={leave}>
        Leave focus
      </HotkeyButton>
    </section>
  );
}
