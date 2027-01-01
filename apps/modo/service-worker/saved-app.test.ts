import { expect, test } from "vitest";

import { createSavedApp } from "./saved-app.ts";

const ORIGIN = "https://modo.test";

function setUp() {
  const server = new Map<string, string>();
  const saved = new Map<string, Response>();
  const downloads: string[] = [];
  const release = (version: string) => {
    server.clear();
    server.set(
      "/",
      `<script src="/assets/${version}.js"></script><link href="/assets/${version}.css">`,
    );
    server.set(`/assets/${version}.js`, `script ${version}`);
    server.set(`/assets/${version}.css`, "@font-face{src:url(/assets/inter.woff2)}");
    server.set("/assets/inter.woff2", "font");
  };
  const app = createSavedApp(
    {
      match: async (path) => await Promise.resolve(saved.get(String(path))?.clone()),
      put: async (path, response) => {
        await Promise.resolve(saved.set(String(path), response));
      },
      delete: async (path) => await Promise.resolve(saved.delete(String(path))),
      keys: async () =>
        await Promise.resolve([...saved.keys()].map((path) => ({ url: `${ORIGIN}${path}` }))),
    },
    async (path) => {
      downloads.push(path);
      const text = server.get(path);
      return await Promise.resolve(new Response(text, { status: text === undefined ? 404 : 200 }));
    },
  );
  const page = async () => await (await app.page()).text();
  release("one");
  return { app, server, saved, downloads, release, page };
}

test("opens the page and its assets without asking the server", async () => {
  const { app, downloads, page } = setUp();
  await app.update();
  downloads.length = 0;
  expect(await page()).toContain("one.js");
  expect(await (await app.asset("/assets/one.js")).text()).toBe("script one");
  expect(downloads).toStrictEqual([]);
});

test("moves to a new version, and drops what only the old one used", async () => {
  const { app, saved, release, page } = setUp();
  await app.update();
  await app.asset("/assets/inter.woff2");
  release("two");
  expect(await page()).toContain("one.js");
  await app.update();
  expect(await page()).toContain("two.js");
  expect([...saved.keys()].toSorted()).toStrictEqual([
    "/",
    "/assets/inter.woff2",
    "/assets/two.css",
    "/assets/two.js",
  ]);
});

test("keeps the working version when part of a new one is missing", async () => {
  const { app, server, release, page } = setUp();
  await app.update();
  release("two");
  server.delete("/assets/two.js");
  await expect(app.update()).rejects.toThrow("404");
  expect(await page()).toContain("one.js");
  expect((await app.asset("/assets/one.js")).ok).toBe(true);
});
