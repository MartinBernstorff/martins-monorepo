import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import { homedir } from "node:os";
import path from "node:path";
import { buffer } from "node:stream/consumers";

import { z } from "zod";

import { createApi } from "./api.ts";
import { createClaudeCode } from "./claude-code.ts";
import { createLessonWriter } from "./lesson-writer.ts";
import { createStaticFiles } from "./static-files.ts";
import { createCourseStore } from "./store.ts";

const LOCALHOST = "127.0.0.1";

const settings = z
  .object({
    COURSES_PORT: z.coerce.number().int().default(3790),
    COURSES_DIR: z.string().default(path.join(homedir(), "courses")),
    COURSES_CLAUDE: z.string().default("claude"),
    COURSES_MODEL: z.string().default("claude-opus-5-6"),
  })
  .parse(process.env);

function reportError(error: unknown) {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
}

const store = createCourseStore(settings.COURSES_DIR);
const writer = createLessonWriter({
  store,
  ask: createClaudeCode({ command: settings.COURSES_CLAUDE, model: settings.COURSES_MODEL }),
  system: await readFile(new URL("writer-prompt.md", import.meta.url), "utf8"),
  reportError,
});
const api = createApi({ store, writer, reportError });
const staticFiles = createStaticFiles(path.resolve(import.meta.dirname, "../dist"));

async function toRequest(incoming: IncomingMessage): Promise<Request> {
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (value !== undefined) {
      headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
  }
  const method = incoming.method ?? "GET";
  const body =
    method === "GET" || method === "HEAD" ? null : new Uint8Array(await buffer(incoming));
  return new Request(new URL(incoming.url ?? "/", `http://${LOCALHOST}`), {
    method,
    headers,
    body,
  });
}

async function respond(incoming: IncomingMessage, outgoing: ServerResponse) {
  try {
    const request = await toRequest(incoming);
    const isApi = new URL(request.url).pathname.startsWith("/api/");
    const response = await (isApi ? api : staticFiles)(request);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    reportError(error);
    outgoing.writeHead(500).end();
  }
}

createServer((incoming, outgoing) => {
  void respond(incoming, outgoing);
}).listen(settings.COURSES_PORT, LOCALHOST, () => {
  process.stdout.write(`Courses are at http://${LOCALHOST}:${settings.COURSES_PORT}\n`);
});
