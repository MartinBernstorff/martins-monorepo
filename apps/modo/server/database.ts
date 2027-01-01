import { DatabaseSync, backup } from "node:sqlite";

import { toTimestamp } from "@martins-monorepo/modo-model";
import type { Timestamp } from "@martins-monorepo/modo-model";
import { Clock, Context, Effect, FileSystem, Layer, Path, PubSub } from "effect";
import { z } from "zod";

import { ConflictError, DatabaseFileError, NotFoundError } from "./errors.ts";
import { MIGRATIONS } from "./migrations.ts";

type Refusal = ConflictError | NotFoundError;
type Run<A> = (sql: DatabaseSync, now: Timestamp) => A;

const VersionSchema = z.object({ user_version: z.int() });

function inTransaction<A>(sql: DatabaseSync, run: () => A): A {
  sql.exec("BEGIN IMMEDIATE");
  try {
    const result = run();
    sql.exec("COMMIT");
    return result;
  } catch (error) {
    if (sql.isTransaction) {
      sql.exec("ROLLBACK");
    }
    throw error;
  }
}

const versionOf = (sql: DatabaseSync) =>
  VersionSchema.parse(sql.prepare("PRAGMA user_version").get()).user_version;

const isRefusal = (error: unknown): error is Refusal =>
  error instanceof NotFoundError || error instanceof ConflictError;

const refusalsOnly = <A>(run: () => A): Effect.Effect<A, Refusal> =>
  Effect.try({ try: run, catch: (error) => error }).pipe(
    Effect.catch((error) => (isRefusal(error) ? Effect.fail(error) : Effect.die(error))),
  );

const fileError = (error: unknown) => new DatabaseFileError({ message: String(error) });

export class Database extends Context.Service<
  Database,
  {
    readonly read: <A>(run: Run<A>) => Effect.Effect<A, Refusal>;
    readonly write: <A>(run: Run<A>) => Effect.Effect<A, Refusal>;
    readonly copyTo: (file: string) => Effect.Effect<void, DatabaseFileError>;
    readonly changes: PubSub.PubSub<"changed">;
  }
>()("modo/Database") {
  static readonly layer = (
    file: string,
    backups: string,
    migrations: readonly string[] = MIGRATIONS,
  ) =>
    Layer.effect(
      Database,
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const paths = yield* Path.Path;
        yield* fs.makeDirectory(paths.dirname(file), { recursive: true });
        const sql = yield* Effect.acquireRelease(
          Effect.try({ try: () => new DatabaseSync(file), catch: fileError }),
          (open) =>
            Effect.sync(() => {
              open.close();
            }),
        );
        const changes = yield* PubSub.sliding<"changed">(1);

        const copyTo = Effect.fnUntraced(function* (target: string) {
          yield* fs.makeDirectory(paths.dirname(target), { recursive: true });
          const unfinished = `${target}.unfinished`;
          yield* Effect.tryPromise({
            try: async () => await backup(sql, unfinished),
            catch: fileError,
          });
          yield* fs.rename(unfinished, target);
        }, Effect.mapError(fileError));

        yield* Effect.try({
          try: () => {
            sql.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
          },
          catch: fileError,
        });
        const version = versionOf(sql);
        if (version > migrations.length) {
          return yield* new DatabaseFileError({
            message: `${file} is from a newer version of Modo (${version})`,
          });
        }
        if (version > 0 && version < migrations.length) {
          const time = yield* Clock.currentTimeMillis;
          yield* copyTo(paths.join(backups, `before-migration-${version + 1}-${time}.sqlite`));
        }
        yield* Effect.try({
          try: () => {
            inTransaction(sql, () => {
              for (const migration of migrations.slice(version)) {
                sql.exec(migration);
              }
              sql.exec(`PRAGMA user_version = ${migrations.length}`);
            });
          },
          catch: fileError,
        });

        const transact = <A>(run: Run<A>) =>
          Clock.currentTimeMillis.pipe(
            Effect.flatMap((time) =>
              refusalsOnly(() => inTransaction(sql, () => run(sql, toTimestamp(new Date(time))))),
            ),
          );

        return Database.of({
          read: transact,
          write: (run) => transact(run).pipe(Effect.tap(() => PubSub.publish(changes, "changed"))),
          copyTo,
          changes,
        });
      }),
    );
}
