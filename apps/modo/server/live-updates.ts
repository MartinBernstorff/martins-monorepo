import { Duration, Effect, PubSub, Schedule, Stream } from "effect";
import { HttpServerResponse } from "effect/http";

import { Database } from "./database.ts";

const HEARTBEAT_EVERY = Duration.seconds(20);
const CHANGED = "data: changed\n\n";
const HEARTBEAT = "event: heartbeat\ndata: alive\n\n";

export const liveUpdates = Effect.gen(function* () {
  const { changes } = yield* Database;
  const messages = Stream.unwrap(
    PubSub.subscribe(changes).pipe(
      Effect.map((subscription) =>
        Stream.concat(
          Stream.make(CHANGED),
          Stream.fromSubscription(subscription).pipe(Stream.map(() => CHANGED)),
        ),
      ),
    ),
  );
  const heartbeats = Stream.fromSchedule(Schedule.spaced(HEARTBEAT_EVERY)).pipe(
    Stream.map(() => HEARTBEAT),
  );
  return HttpServerResponse.stream(Stream.merge(messages, heartbeats).pipe(Stream.encodeText), {
    contentType: "text/event-stream",
    headers: { "cache-control": "no-cache", "x-accel-buffering": "no" },
  });
});
