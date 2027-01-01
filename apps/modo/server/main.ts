import { createServer } from "node:http";

import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Effect, Layer, Path } from "effect";
import { HttpRouter } from "effect/http";

import { apiRoutes } from "./api.ts";
import { dailyBackups } from "./backups.ts";
import { Database } from "./database.ts";
import { staticFiles } from "./static-files.ts";
import { BoardStore } from "./store.ts";

const app = Layer.unwrap(
  Effect.gen(function* () {
    const paths = yield* Path.Path;
    const inApp = (...segments: string[]) => paths.resolve(import.meta.dirname, "..", ...segments);
    const file = yield* Config.String("MODO_DATABASE").pipe(
      Config.withDefault(inApp("modo.sqlite")),
    );
    const backups = paths.join(paths.dirname(file), "backups");

    return Layer.mergeAll(apiRoutes, staticFiles(inApp("dist")), dailyBackups(backups)).pipe(
      Layer.provide(BoardStore.layer),
      Layer.provide(Database.layer(file, backups)),
    );
  }),
);

const server = NodeHttpServer.layerConfig(createServer, {
  host: Config.String("MODO_LISTEN").pipe(Config.withDefault("127.0.0.1")),
  port: Config.Port("MODO_PORT").pipe(Config.withDefault(3791)),
  gracefulShutdownTimeout: Config.succeed("2 seconds"),
});

HttpRouter.serve(app, { disableLogger: true }).pipe(
  Layer.provide(server),
  Layer.provide(NodeServices.layer),
  Layer.launch,
  NodeRuntime.runMain,
);
