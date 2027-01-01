import { DatabaseSync } from "node:sqlite";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Duration, Effect, FileSystem, Layer, Path } from "effect";
import { TestClock } from "effect/testing";

import { backUpToday } from "./backups.ts";
import { Database } from "./database.ts";

const FIRST = "CREATE TABLE note (text TEXT NOT NULL) STRICT;";
const SECOND = "ALTER TABLE note ADD COLUMN color TEXT;";

const notesIn = (file: string) => {
  const sql = new DatabaseSync(file, { readOnly: true });
  const rows = sql.prepare("SELECT * FROM note").all();
  sql.close();
  return rows;
};

it.layer(NodeServices.layer)("the database", (test) => {
  test.effect("is copied before a migration, and migrated once", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const paths = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "modo-database-" });
      const file = paths.join(root, "data", "modo.sqlite");
      const backups = paths.join(root, "backups");
      const open = (...migrations: readonly string[]) =>
        Effect.scoped(
          Effect.gen(function* () {
            const context = yield* Layer.build(Database.layer(file, backups, migrations));
            return yield* Database.pipe(
              Effect.flatMap(({ write }) =>
                write((sql) => {
                  sql.exec("INSERT INTO note (text) VALUES ('hello')");
                }),
              ),
              Effect.provide(context),
            );
          }),
        );

      yield* open(FIRST);
      expect(yield* fs.exists(backups)).toBe(false);
      yield* open(FIRST, SECOND);
      yield* open(FIRST, SECOND);
      const copies = yield* fs.readDirectory(backups);
      expect(copies).toHaveLength(1);
      expect(copies[0]).toMatch(/^before-migration-2-\d+\.sqlite$/u);
      expect(notesIn(paths.join(backups, copies[0] ?? ""))).toStrictEqual([
        expect.objectContaining({ text: "hello" }),
      ]);
      expect(notesIn(file)).toHaveLength(3);

      const failed = yield* Effect.exit(open(FIRST, SECOND, "INSERT INTO nowhere VALUES (1);"));
      expect(failed._tag).toBe("Failure");
      const older = yield* Effect.exit(open(FIRST));
      expect(older._tag).toBe("Failure");
      yield* open(FIRST, SECOND);
      expect(notesIn(file)).toHaveLength(4);
    }),
  );

  test.effect("is copied once a day, and keeps 14 copies", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const paths = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "modo-backups-" });
      const backups = paths.join(root, "backups");
      yield* fs.makeDirectory(backups);
      yield* fs.writeFileString(paths.join(backups, "before-migration-2-1.sqlite"), "");
      const database = Database.layer(paths.join(root, "modo.sqlite"), backups, [FIRST]);
      const context = yield* Layer.build(database);

      for (let hour = 0; hour < 20 * 24; hour += 8) {
        yield* backUpToday(backups).pipe(Effect.provide(context));
        yield* TestClock.adjust(Duration.hours(8));
      }
      const copies = (yield* fs.readDirectory(backups)).toSorted();
      expect(copies).toHaveLength(15);
      expect(copies.slice(0, 2)).toStrictEqual([
        "before-migration-2-1.sqlite",
        "daily-1970-01-07.sqlite",
      ]);
      expect(copies.at(-1)).toBe("daily-1970-01-20.sqlite");
      expect(notesIn(paths.join(backups, "daily-1970-01-20.sqlite"))).toStrictEqual([]);
    }),
  );
});
