import { Clock, Duration, Effect, FileSystem, Layer, Path, Schedule } from "effect";

import { Database } from "./database.ts";

const KEPT = 14;
const CHECK_EVERY = Duration.hours(1);
const DAILY = /^daily-\d{4}-\d{2}-\d{2}\.sqlite$/u;

export const backUpToday = Effect.fnUntraced(function* (folder: string) {
  const database = yield* Database;
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const today = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 10);
  const target = paths.join(folder, `daily-${today}.sqlite`);
  if (yield* fs.exists(target)) {
    return;
  }
  yield* database.copyTo(target);
  const daily = (yield* fs.readDirectory(folder)).filter((name) => DAILY.test(name)).toSorted();
  yield* Effect.forEach(daily.slice(0, -KEPT), (name) => fs.remove(paths.join(folder, name)));
});

export const dailyBackups = (folder: string) =>
  Layer.effectDiscard(
    backUpToday(folder).pipe(
      Effect.catchCause((cause) => Effect.logError("The daily backup failed", cause)),
      Effect.repeat(Schedule.spaced(CHECK_EVERY)),
      Effect.forkScoped,
    ),
  );
