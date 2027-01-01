import { NodeRuntime, NodeServices } from "@effect/platform-node";
import { Console, Effect, Layer } from "effect";

import { findAddress } from "./address.ts";
import { runModo } from "./command.ts";
import { Modo } from "./modo.ts";

const modo = Layer.unwrap(findAddress.pipe(Effect.map((address) => Modo.layer(address))));

runModo(process.argv.slice(2), modo).pipe(
  Effect.catchTag("CommandFailure", ({ message }) =>
    Console.error(message).pipe(
      Effect.andThen(
        Effect.sync(() => {
          process.exitCode = 1;
        }),
      ),
    ),
  ),
  Effect.provide(NodeServices.layer),
  NodeRuntime.runMain,
);
