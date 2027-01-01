import { Config, Effect, FileSystem, Option, Path } from "effect";
import { z } from "zod";

import { fail, valid } from "./failure.ts";

const AddressSchema = z.url({ protocol: /^https?$/u, error: "Modo's address is not a URL" });

export const findAddress = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const fromEnvironment = yield* Config.String("MODO_URL").pipe(Config.option, Effect.orDie);
  const home = yield* Config.String("HOME").pipe(Effect.orDie);
  const file = paths.join(home, ".config", "modo", "url");
  const address = Option.isSome(fromEnvironment)
    ? fromEnvironment.value
    : yield* fs
        .readFileString(file)
        .pipe(Effect.catch(() => fail(`Put Modo's address in ${file}, or in MODO_URL`)));
  return (yield* valid(AddressSchema, address.trim())).replace(/\/+$/u, "");
});
