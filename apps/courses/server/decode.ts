import { Effect } from "effect";
import { z } from "zod";

import { InvalidDataError } from "./errors.ts";

export const decode = <S extends z.ZodType>(
  schema: S,
  value: unknown,
): Effect.Effect<z.output<S>, InvalidDataError> =>
  Effect.suspend(() => {
    const result = schema.safeParse(value);
    return result.success
      ? Effect.succeed(result.data)
      : Effect.fail(new InvalidDataError({ message: z.prettifyError(result.error) }));
  });

export const decodeJson = <S extends z.ZodType>(schema: S, text: string) =>
  Effect.try({
    try: (): unknown => JSON.parse(text),
    catch: (error) => new InvalidDataError({ message: String(error) }),
  }).pipe(Effect.flatMap((value) => decode(schema, value)));
