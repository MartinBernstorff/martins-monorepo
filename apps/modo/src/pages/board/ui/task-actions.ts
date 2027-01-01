import { isSnoozed } from "@martins-monorepo/modo-model";
import type { Task } from "@martins-monorepo/modo-model";

export const TASK_HOTKEYS = {
  edit: "E",
  snooze: "S",
  toggleSnooze: "Space",
  focus: "W",
  archive: "A",
  next: "Tab",
  previous: "Shift+Tab",
  delete: "Shift+D",
} as const;

export type TaskActionId = keyof typeof TASK_HOTKEYS;

export function taskActions(task: Task, now: Date) {
  const labels = [
    ["edit", "Edit"],
    ["snooze", "Snooze until…"],
    ["toggleSnooze", isSnoozed(task, now) ? "Unsnooze" : "Snooze until tomorrow"],
    ["focus", task.focused ? "Leave focus" : "Focus"],
    ["archive", "Archive"],
    ["next", "Move to the next column"],
    ["previous", "Move to the previous column"],
    ["delete", "Delete"],
  ] as const;
  return labels.map(([id, label]) => ({ id, label, hotkey: TASK_HOTKEYS[id] }));
}
