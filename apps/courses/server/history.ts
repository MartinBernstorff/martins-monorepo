import { Cause, Context, Effect, Exit, Layer, Queue, Semaphore, Stream } from "effect";
import type { PlatformError } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { GitError } from "./errors.ts";

const NETWORK_TIMEOUT = "1 minute";
const SYNC_INTERVAL = "5 minutes";
const SUCCESS = ChildProcessSpawner.ExitCode(0);
const EDITED_BY_HAND = "Edit files by hand";

type RecordChange = (
  message: string,
) => <A, E, R>(change: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;

export class CourseHistory extends Context.Service<
  CourseHistory,
  {
    readonly record: RecordChange;
    readonly sync: Effect.Effect<void, GitError | PlatformError.PlatformError>;
  }
>()("courses/CourseHistory") {
  static readonly none = Layer.effect(
    CourseHistory,
    Semaphore.make(1).pipe(
      Effect.map((lock) =>
        CourseHistory.of({
          record: () => (change) => Semaphore.withPermit(lock, change),
          sync: Effect.void,
        }),
      ),
    ),
  );

  static readonly git = (root: string) =>
    Layer.effect(
      CourseHistory,
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
        const lock = yield* Semaphore.make(1);
        const syncLock = yield* Semaphore.make(1);

        const run = Effect.fnUntraced(function* (args: readonly string[]) {
          const child = yield* spawner.spawn(
            ChildProcess.make("git", args, {
              cwd: root,
              env: { GIT_TERMINAL_PROMPT: "0" },
              extendEnv: true,
              forceKillAfter: "5 seconds",
            }),
          );
          const [, errors, code] = yield* Effect.all(
            [
              Stream.runDrain(child.stdout),
              child.stderr.pipe(Stream.decodeText(), Stream.mkString),
              child.exitCode,
            ],
            { concurrency: "unbounded" },
          );
          return { errors, code };
        }, Effect.scoped);

        const git = Effect.fnUntraced(function* (args: readonly string[]) {
          const { errors, code } = yield* run(args);
          if (code !== SUCCESS) {
            return yield* new GitError({
              message: `git ${args.join(" ")} stopped with code ${code}: ${errors}`,
            });
          }
        });

        const overNetwork = (args: readonly string[]) =>
          git(args).pipe(
            Effect.timeoutOrElse({
              duration: NETWORK_TIMEOUT,
              orElse: () =>
                Effect.fail(
                  new GitError({
                    message: `git ${args.join(" ")} took longer than ${NETWORK_TIMEOUT}`,
                  }),
                ),
            }),
          );

        const commit = Effect.fnUntraced(function* (message: string) {
          yield* git(["add", "--all"]);
          const { code } = yield* run(["diff", "--cached", "--quiet"]);
          if (code !== SUCCESS) {
            yield* git(["commit", "--quiet", "--message", message]);
          }
        });

        const includeRemoteChanges = Effect.gen(function* () {
          yield* commit(EDITED_BY_HAND);
          const { code } = yield* run(["merge-base", "--is-ancestor", "@{upstream}", "HEAD"]);
          if (code !== SUCCESS) {
            yield* git(["rebase", "--quiet", "@{upstream}"]).pipe(
              Effect.onError(() => Effect.ignore(git(["rebase", "--abort"]))),
            );
          }
        }).pipe(Effect.uninterruptible);

        const sync = Effect.gen(function* () {
          yield* overNetwork(["fetch", "--quiet"]);
          yield* Semaphore.withPermit(lock, includeRemoteChanges);
          yield* overNetwork(["push", "--quiet", "origin", "HEAD"]);
        }).pipe((syncing) => Semaphore.withPermit(syncLock, syncing));

        const unsynced = yield* Queue.sliding<true>(1);
        yield* sync.pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterruptsOnly(cause)
              ? Effect.failCause(cause)
              : Effect.logError("The courses are not synced with GitHub", cause),
          ),
          Effect.andThen(Queue.take(unsynced).pipe(Effect.timeoutOption(SYNC_INTERVAL))),
          Effect.forever,
          Effect.forkScoped,
        );

        const commitAndPush = (message: string) =>
          commit(message).pipe(
            Effect.catchCause((cause) => Effect.logError("A change is not committed", cause)),
            Effect.andThen(Queue.offer(unsynced, true)),
          );

        return CourseHistory.of({
          record: (message) => (change) =>
            change.pipe(
              Effect.onExit((exit) =>
                Exit.isSuccess(exit) ? commitAndPush(message) : Effect.void,
              ),
              Effect.uninterruptible,
              (recorded) => Semaphore.withPermit(lock, recorded),
            ),
          sync,
        });
      }),
    );
}
