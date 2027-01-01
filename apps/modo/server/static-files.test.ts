import { NodeHttpServer } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path } from "effect";
import { HttpClient, HttpRouter } from "effect/http";

import { staticFiles } from "./static-files.ts";

it.layer(NodeHttpServer.layerTest)("the built app", (test) => {
  test.effect("caches assets forever, and always checks the page that names them", () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const paths = yield* Path.Path;
      const root = yield* fs.makeTempDirectoryScoped({ prefix: "modo-dist-" });
      yield* fs.makeDirectory(paths.join(root, "assets"));
      yield* fs.writeFileString(paths.join(root, "index.html"), "the page");
      yield* fs.writeFileString(paths.join(root, "assets", "app.js"), "the script");
      yield* fs.writeFileString(paths.join(root, "service-worker.js"), "the worker");
      yield* Layer.build(HttpRouter.serve(staticFiles(root), { disableLogger: true }));

      const get = Effect.fnUntraced(function* (url: string) {
        const response = yield* HttpClient.get(url);
        const { "cache-control": cache, "content-type": type } = response.headers;
        return { status: response.status, cache, type, text: yield* response.text };
      });

      const page = { status: 200, cache: "no-cache", text: "the page" };
      expect(yield* get("/")).toMatchObject(page);
      expect(yield* get("/flow/kinds")).toMatchObject(page);
      expect((yield* get("/")).type).toContain("text/html");

      const worker = yield* get("/service-worker.js");
      expect(worker).toMatchObject({ status: 200, cache: "no-cache", text: "the worker" });
      expect(worker.type).toContain("javascript");

      const script = yield* get("/assets/app.js");
      expect(script).toMatchObject({ status: 200, text: "the script" });
      expect(script.cache).toContain("immutable");
      expect(script.type).toContain("javascript");

      expect((yield* get("/assets/missing.js")).status).toBe(404);
      expect((yield* get("/assets/..%2Findex.html")).text).not.toBe("the page");
    }),
  );
});
