import { readFile } from "node:fs/promises";
import path from "node:path";

const TYPES: ReadonlyMap<string, string> = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript"],
  [".css", "text/css"],
  [".svg", "image/svg+xml"],
  [".woff2", "font/woff2"],
  [".woff", "font/woff"],
]);

async function respondWith(file: string, cacheControl: string) {
  const content = await readFile(file);
  return new Response(new Uint8Array(content), {
    headers: {
      "cache-control": cacheControl,
      "content-type": TYPES.get(path.extname(file)) ?? "application/octet-stream",
    },
  });
}

export function createStaticFiles(root: string) {
  const assets = path.join(root, "assets") + path.sep;
  return async (request: Request): Promise<Response> => {
    const file = path.resolve(root, `.${path.posix.normalize(new URL(request.url).pathname)}`);
    if (file.startsWith(assets)) {
      try {
        return await respondWith(file, "public, max-age=31536000, immutable");
      } catch {
        return new Response("Not found", { status: 404 });
      }
    }
    return await respondWith(path.join(root, "index.html"), "no-cache");
  };
}
