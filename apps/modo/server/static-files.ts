import { Effect, Layer, Path } from "effect";
import { HttpRouter, HttpServerResponse, HttpStaticServer } from "effect/http";

export const staticFiles = (root: string) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const paths = yield* Path.Path;
      const page = HttpServerResponse.file(paths.join(root, "index.html"), {
        contentType: "text/html; charset=utf-8",
        headers: { "cache-control": "no-cache" },
      });
      return Layer.mergeAll(
        HttpStaticServer.layer({
          root: paths.join(root, "assets"),
          prefix: "/assets",
          index: undefined,
          cacheControl: "public, max-age=31536000, immutable",
        }),
        HttpRouter.add("GET", "/*", page),
      );
    }),
  );
