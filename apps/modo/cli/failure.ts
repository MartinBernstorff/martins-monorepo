import { Data, Effect } from "effect";
import { z } from "zod";

export class CommandFailure extends Data.TaggedError("CommandFailure")<{
  readonly message: string;
}> {}

export const fail = (message: string) => Effect.fail(new CommandFailure({ message }));

export const valid = <S extends z.ZodType>(
  schema: S,
  value: unknown,
): Effect.Effect<z.output<S>, CommandFailure> => {
  const result = schema.safeParse(value);
  return result.success ? Effect.succeed(result.data) : fail(z.prettifyError(result.error));
};
