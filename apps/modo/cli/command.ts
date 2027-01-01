import type { Layer } from "effect";
import { Command } from "effect/cli";

import { boardCommand } from "./board.ts";
import { columnCommand } from "./column.ts";
import type { Modo } from "./modo.ts";
import { taskCommand } from "./task.ts";

const FLAG = /^--[a-z-]+$/u;
const DASHED_TEXT = /^-.*\s/su;

const joinDashedText = (args: readonly string[]) =>
  args.flatMap((arg, index) => {
    const isText = (at: number) =>
      FLAG.test(args[at - 1] ?? "") && DASHED_TEXT.test(args[at] ?? "");
    if (isText(index)) {
      return [];
    }
    return isText(index + 1) ? [`${arg}=${args[index + 1]}`] : [arg];
  });

const modoCommand = Command.make("modo").pipe(
  Command.withDescription(
    "Change the tasks and settings of Modo, a kanban board. Prints JSON. Changes show at once in open browsers.",
  ),
  Command.withSubcommands([taskCommand, boardCommand, columnCommand]),
);

export const runModo = <E, R>(args: readonly string[], modo: Layer.Layer<Modo, E, R>) =>
  Command.runWith(modoCommand.pipe(Command.provide(modo)), { version: "1.0.0" })(
    joinDashedText(args),
  );
