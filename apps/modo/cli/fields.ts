import { withScheme } from "@martins-monorepo/modo-model";
import { Clock, Console, Effect, Option } from "effect";

import { parseSnoozeText } from "../src/pages/board/model/snooze-time.ts";
import { fail } from "./failure.ts";

export const print = (value: unknown) => Console.log(JSON.stringify(value, null, 2));

export const currentDate = Clock.currentTimeMillis.pipe(Effect.map((time) => new Date(time)));

export const given = (fields: Readonly<Record<string, unknown>>) =>
  Object.fromEntries(
    Object.entries(fields).flatMap(([name, value]) => {
      const field = Option.isOption(value) ? Option.getOrUndefined(value) : value;
      return field === undefined ? [] : [[name, field]];
    }),
  );

export const linkFrom = Option.map((text: string) => withScheme(text) || null);

export const snoozeFrom = Effect.fnUntraced(function* (text: Option.Option<string>) {
  if (Option.isNone(text)) {
    return Option.none();
  }
  if (text.value.trim() === "") {
    return Option.some(null);
  }
  const until = parseSnoozeText(text.value, yield* currentDate);
  return until === null
    ? yield* fail(`"${text.value}" is not a time. Try "tomorrow", "monday 9am" or "+3d"`)
    : Option.some(until);
});

export const requireChange = (change: object) =>
  Object.keys(change).length === 0
    ? fail("Nothing to change. Give at least one flag; see --help")
    : Effect.void;
