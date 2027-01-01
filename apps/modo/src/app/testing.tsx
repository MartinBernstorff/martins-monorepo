import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { NodeServices } from "@effect/platform-node";
import { TaskSchema, toSnoozedUntil } from "@martins-monorepo/modo-model";
import type { NewTask, Task } from "@martins-monorepo/modo-model";
import { createMemoryHistory } from "@tanstack/react-router";
import { act, render, screen, within } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { Effect, Layer, Logger, ManagedRuntime } from "effect";
import { HttpRouter } from "effect/http";
import { afterEach, vi } from "vitest";

import { apiRoutes } from "../../server/api.ts";
import { Database } from "../../server/database.ts";
import { BoardStore } from "../../server/store.ts";
import { newTaskId } from "../../server/testing.ts";
import { App } from "./app.tsx";

const disposals: (() => Promise<void>)[] = [];
let hoveredElement: Element | null = null;

afterEach(async () => {
  hoveredElement = null;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  for (const dispose of disposals.splice(0)) {
    // oxlint-disable-next-line no-await-in-loop -- the folder goes last
    await dispose();
  }
});

function stubHover() {
  const original = document.querySelectorAll.bind(document);
  vi.spyOn(document, "querySelectorAll").mockImplementation((selector: string) => {
    if (!selector.endsWith(":hover")) {
      return original(selector);
    }
    const match = hoveredElement?.closest(selector.replace(":hover", ""));
    if (!(match instanceof HTMLElement)) {
      return original("[data-test-hovered]");
    }
    match.dataset["testHovered"] = "";
    const found = original("[data-test-hovered]");
    delete match.dataset["testHovered"];
    return found;
  });
}

export function inFuture(minutes: number) {
  return toSnoozedUntil(new Date(Date.now() + minutes * 60_000));
}

export function hover(element: Element | null) {
  hoveredElement = element;
}

export async function openApp() {
  const root = await mkdtemp(path.join(tmpdir(), "modo-app-"));
  const services = BoardStore.layer.pipe(
    Layer.provideMerge(Database.layer(path.join(root, "modo.sqlite"), path.join(root, "backups"))),
    Layer.provide(NodeServices.layer),
    Layer.provideMerge(Logger.layer([])),
  );
  const runtime = ManagedRuntime.make(services);
  const { handler, dispose } = HttpRouter.toWebHandler(apiRoutes.pipe(Layer.provide(services)), {
    memoMap: runtime.memoMap,
    disableLogger: true,
  });
  disposals.push(
    dispose,
    async () => await runtime.dispose(),
    async () => {
      await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    },
  );
  const store = await runtime.runPromise(BoardStore);
  const run = async <A, E>(effect: Effect.Effect<A, E>) => await runtime.runPromise(effect);

  const sources = new Set<EventTarget>();
  vi.stubGlobal(
    "EventSource",
    class extends EventTarget {
      constructor() {
        super();
        sources.add(this);
      }
      close() {
        sources.delete(this);
      }
    },
  );
  let failure: string | null = null;
  let isOffline = false;
  vi.stubGlobal("fetch", async (target: string, init?: RequestInit) => {
    if (isOffline) {
      throw new TypeError("Failed to fetch");
    }
    if (failure !== null && init?.method !== "GET") {
      return Response.json({ message: failure }, { status: 500 });
    }
    return await handler(new Request(new URL(target, "http://localhost"), init));
  });
  stubHover();

  const columns = await run(store.columns);
  const columnId = (title: string) => {
    const id = columns.find((column) => column.title === title)?.id;
    if (id === undefined) {
      throw new Error(`There is no column ${title}`);
    }
    return id;
  };

  return {
    user: userEvent.setup(),
    store,
    run,
    columnId,
    async addTask(title: string, fields: Partial<NewTask> = {}): Promise<Task> {
      const values = TaskSchema.pick({ title: true, notes: true }).parse({ title, notes: "" });
      return await run(
        store.addTask({
          id: newTaskId(),
          columnId: columnId("To do"),
          link: null,
          snoozedUntil: null,
          tagIds: [],
          ...values,
          ...fields,
        }),
      );
    },
    async stored(title: string) {
      const tasks = await run(store.tasks);
      return tasks.find((task) => task.title === title);
    },
    async open(page: "/" | "/add" = "/") {
      render(<App history={createMemoryHistory({ initialEntries: [page] })} />);
      if (page === "/") {
        await screen.findByRole("region", { name: "To do" });
      }
    },
    notifyBrowsers() {
      act(() => {
        for (const source of sources) {
          source.dispatchEvent(new Event("message"));
        }
      });
    },
    setOffline(value: boolean) {
      isOffline = value;
    },
    failWith(message: string | null) {
      failure = message;
    },
  };
}

export function cardsIn(title: string) {
  const list = screen.getByRole("list", { name: `Tasks in ${title}` });
  return within(list)
    .queryAllByRole("listitem")
    .map((item) => item.querySelector("a, button")?.textContent);
}

export function card(title: string) {
  const match = screen
    .getAllByText(title)
    .map((element) => element.closest("[data-task-id]"))
    .find((element) => element !== null);
  if (match === undefined || match === null) {
    throw new Error(`There is no card ${title}`);
  }
  return match;
}
