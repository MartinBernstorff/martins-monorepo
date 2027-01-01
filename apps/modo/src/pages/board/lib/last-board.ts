import { BoardIdSchema } from "@martins-monorepo/modo-model";
import type { BoardId } from "@martins-monorepo/modo-model";

const KEY = "modo:last-board";

export function readLastBoard() {
  return BoardIdSchema.safeParse(localStorage.getItem(KEY)).data;
}

export function rememberBoard(id: BoardId) {
  localStorage.setItem(KEY, id);
}
