import { createServer } from "node:http";

import { NodeHttpServer, NodeRuntime, NodeServices } from "@effect/platform-node";
import { Config, Effect, FileSystem, Layer, Path } from "effect";
import { HttpRouter } from "effect/http";

import { apiRoutes } from "./api.ts";
import { ClaudeCode } from "./claude-code.ts";
import { CourseHistory } from "./history.ts";
import { Illustrator } from "./illustrator.ts";
import { LessonWriter } from "./lesson-writer.ts";
import { staticFiles } from "./static-files.ts";
import { CourseStore } from "./store.ts";

const app = Layer.unwrap(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const paths = yield* Path.Path;
    const inApp = (...segments: string[]) => paths.resolve(import.meta.dirname, "..", ...segments);

    const settings = yield* Config.all({
      courses: Config.String("COURSES_DIR").pipe(Config.withDefault(inApp("courses"))),
      command: Config.String("COURSES_CLAUDE").pipe(Config.withDefault("claude")),
      model: Config.String("COURSES_MODEL").pipe(Config.withDefault("claude-opus-5-6")),
      sync: Config.Boolean("COURSES_SYNC").pipe(Config.withDefault(false)),
    });
    const system = yield* fs.readFileString(inApp("server", "writer-prompt.md"));
    const drawing = yield* fs.readFileString(inApp("server", "illustrator-prompt.md"));

    return Layer.mergeAll(apiRoutes, staticFiles(inApp("dist"))).pipe(
      Layer.provide(LessonWriter.layer(system)),
      Layer.provide(Illustrator.layer(drawing)),
      Layer.provide(ClaudeCode.layer(settings)),
      Layer.provide(CourseStore.layer(settings.courses)),
      Layer.provide(settings.sync ? CourseHistory.git(settings.courses) : CourseHistory.none),
    );
  }),
);

const server = NodeHttpServer.layerConfig(createServer, {
  host: Config.String("COURSES_LISTEN").pipe(Config.withDefault("127.0.0.1")),
  port: Config.Port("COURSES_PORT").pipe(Config.withDefault(3790)),
  gracefulShutdownTimeout: Config.succeed("2 seconds"),
});

HttpRouter.serve(app, { disableLogger: true }).pipe(
  Layer.provide(server),
  Layer.provide(NodeServices.layer),
  Layer.launch,
  NodeRuntime.runMain,
);
