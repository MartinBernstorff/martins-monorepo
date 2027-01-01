import { Effect, Layer, Path } from "effect";
import { HttpRouter, HttpServerResponse, HttpStaticServer } from "effect/http";

const ROOT_FILES = [
  ["service-worker.js", "text/javascript; charset=utf-8"],
  ["manifest.webmanifest", "application/manifest+json"],
  ["icon.svg", "image/svg+xml"],
] as const;

export const staticFiles = (root: string) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const paths = yield* Path.Path;
      const checked = (name: string, contentType: string) =>
        HttpServerResponse.file(paths.join(root, name), {
          contentType,
          headers: { "cache-control": "no-cache" },
        });
      return Layer.mergeAll(
        HttpStaticServer.layer({
          root: paths.join(root, "assets"),
          prefix: "/assets",
          index: undefined,
          cacheControl: "public, max-age=31536000, immutable",
        }),
        ...ROOT_FILES.map(([name, type]) => HttpRouter.add("GET", `/${name}`, checked(name, type))),
        HttpRouter.add("GET", "/*", checked("index.html", "text/html; charset=utf-8")),
      );
    }),
  );
