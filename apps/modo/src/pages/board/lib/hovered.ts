import { ColumnIdSchema, TaskIdSchema } from "@martins-monorepo/modo-model";

function hovered(selector: string) {
  const matches = document.querySelectorAll(`${selector}:hover`);
  const element = matches.item(matches.length - 1);
  return element instanceof HTMLElement ? element.dataset : undefined;
}

export function hoveredTaskId() {
  return TaskIdSchema.safeParse(hovered("[data-task-id]")?.taskId).data;
}

export function hoveredColumnId() {
  return ColumnIdSchema.safeParse(hovered("[data-column-id]")?.columnId).data;
}
