import { Context, Effect, FileSystem, Layer, Stream } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { z } from "zod";

import { decodeJson } from "./decode.ts";
import { ClaudeCodeError } from "./errors.ts";
import type { InvalidDataError } from "./errors.ts";

const TIMEOUT = "10 minutes";
const ERROR_TAIL = 500;

const ResultSchema = z.object({ is_error: z.boolean(), result: z.string() });

export type AskClaude = (request: {
  readonly system: string;
  readonly prompt: string;
}) => Effect.Effect<string, ClaudeCodeError | InvalidDataError | PlatformError.PlatformError>;

const argumentsFor = (model: string, system: string) => [
  "--print",
  "--restricted",
  "--strict-mcp-config",
  "--disable-slash-commands",
  "--no-session-persistence",
  "--tools",
  "",
  "--output-format",
  "json",
  "--model",
  model,
  "--effort",
  "medium",
  "--system-prompt",
  system,
];

export class ClaudeCode extends Context.Service<ClaudeCode, { readonly ask: AskClaude }>()(
  "courses/ClaudeCode",
) {
  static readonly layer = ({
    command,
    model,
  }: {
    readonly command: string;
    readonly model: string;
  }) =>
    Layer.effect(
      ClaudeCode,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        const run = Effect.fnUntraced(function* (system: string, prompt: string) {
          const cwd = yield* fs.makeTempDirectoryScoped({ prefix: "courses-" });
          const child = yield* spawner.spawn(
            ChildProcess.make(command, argumentsFor(model, system), {
              cwd,
              env: { ANTHROPIC_API_KEY: undefined, ANTHROPIC_AUTH_TOKEN: undefined },
              extendEnv: true,
              stdin: Stream.make(prompt).pipe(Stream.encodeText),
              forceKillAfter: "5 seconds",
            }),
          );
          const [output, errors, code] = yield* Effect.all(
            [
              child.stdout.pipe(Stream.decodeText(), Stream.mkString),
              child.stderr.pipe(Stream.decodeText(), Stream.mkString),
              child.exitCode,
            ],
            { concurrency: "unbounded" },
          );
          if (code !== ChildProcessSpawner.ExitCode(0)) {
            const detail = (errors || output).slice(-ERROR_TAIL);
            return yield* new ClaudeCodeError({
              message: `Claude Code stopped with code ${code}: ${detail}`,
            });
          }
          return output;
        }, Effect.scoped);

        return ClaudeCode.of({
          ask: Effect.fn("ClaudeCode.ask")(function* ({ system, prompt }) {
            const output = yield* run(system, prompt).pipe(
              Effect.timeoutOrElse({
                duration: TIMEOUT,
                orElse: () =>
                  Effect.fail(
                    new ClaudeCodeError({ message: `Claude Code took longer than ${TIMEOUT}` }),
                  ),
              }),
            );
            const { is_error: isError, result } = yield* decodeJson(ResultSchema, output);
            if (isError) {
              return yield* new ClaudeCodeError({
                message: `Claude Code reported an error: ${result.slice(0, ERROR_TAIL)}`,
              });
            }
            return result;
          }),
        });
      }),
    );
}
