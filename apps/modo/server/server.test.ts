import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { BoardSchema, TaskSchema, newTagGroupId, newTagId } from "@martins-monorepo/modo-model";
import { Effect } from "effect";
import { z } from "zod";

import { newBoardId, newColumnId, newTaskId, startServer } from "./testing.ts";

const CountSchema = z.object({ count: z.int() });

it.layer(NodeServices.layer)("the modo server", (test) => {
  test.effect("starts with one board, a column for new tasks and an archive", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const [board] = yield* server.boards;
      const columns = yield* server.columns;
      expect(columns.map(({ title }) => title)).toStrictEqual(["To do", "Doing", "Archive"]);
      expect(board?.defaultColumnId).toBe(columns[0]?.id);
      expect(board?.archiveColumnId).toBe(columns[2]?.id);
    }),
  );

  describe("moving tasks", () => {
    test.effect("writes one row, and puts new tasks at the bottom", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const todo = yield* server.column("To do");
        const a = yield* server.addTask("a", todo);
        const b = yield* server.addTask("b", todo);
        const c = yield* server.addTask("c", todo);
        expect(yield* server.titlesIn(todo)).toBe("a b c");

        const written = server.database.read((sql) =>
          CountSchema.parse(sql.prepare("SELECT total_changes() AS count").get()),
        );
        const before = yield* written;
        expect(yield* server.move(c, todo, a)).toBe(200);
        expect((yield* written).count - before.count).toBe(1);
        expect(yield* server.titlesIn(todo)).toBe("a c b");

        yield* server.move(b, todo, null);
        expect(yield* server.titlesIn(todo)).toBe("b a c");
        yield* server.move(b, todo, c);
        expect(yield* server.titlesIn(todo)).toBe("a c b");
      }),
    );

    test.effect("never reuses the rank of a deleted task, which comes back where it was", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const todo = yield* server.column("To do");
        const a = yield* server.addTask("a", todo);
        const b = yield* server.addTask("b", todo);
        const c = yield* server.addTask("c", todo);
        yield* server.addTask("d", todo);
        expect(yield* server.status("DELETE", `/tasks/${b}`)).toBe(204);
        expect(yield* server.titlesIn(todo)).toBe("a c d");

        expect(yield* server.move(c, todo, a)).toBe(200);
        expect(yield* server.status("POST", `/tasks/${b}/restore`)).toBe(200);
        expect(yield* server.titlesIn(todo)).toBe("a c b d");
      }),
    );

    test.effect("counts a deleted last task when adding to the bottom", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const todo = yield* server.column("To do");
        const a = yield* server.addTask("a", todo);
        yield* server.status("DELETE", `/tasks/${a}`);
        yield* server.addTask("b", todo);
        yield* server.status("POST", `/tasks/${a}/restore`);
        expect(yield* server.titlesIn(todo)).toBe("a b");
      }),
    );

    test.effect("refuses a place that no longer exists, and changes nothing", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const todo = yield* server.column("To do");
        const doing = yield* server.column("Doing");
        const a = yield* server.addTask("a", todo);
        const b = yield* server.addTask("b", doing);
        expect(yield* server.move(a, todo, b)).toBe(409);
        expect(yield* server.move(a, newColumnId(), null)).toBe(404);
        expect(yield* server.move(newTaskId(), todo, null)).toBe(404);
        expect(yield* server.titlesIn(todo)).toBe("a");
      }),
    );
  });

  test.effect("changes only the fields it gets", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const todo = yield* server.column("To do");
      const id = yield* server.addTask("a", todo, { notes: "keep", link: "https://example.com" });
      const changed = yield* server.read(TaskSchema, "PATCH", `/tasks/${id}`, { title: "b" });
      expect(changed).toMatchObject({ title: "b", notes: "keep", link: "https://example.com" });
      const cleared = yield* server.read(TaskSchema, "PATCH", `/tasks/${id}`, { link: null });
      expect(cleared).toMatchObject({ title: "b", link: null });
    }),
  );

  test.effect("keeps at most one task in focus", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const todo = yield* server.column("To do");
      const a = yield* server.addTask("a", todo);
      const b = yield* server.addTask("b", todo);
      const focused = server.tasks.pipe(
        Effect.map((tasks) => tasks.filter((task) => task.focused).map(({ title }) => title)),
      );
      yield* server.status("PATCH", `/tasks/${a}`, { focused: true });
      yield* server.status("PATCH", `/tasks/${b}`, { focused: true });
      expect(yield* focused).toStrictEqual(["b"]);
      yield* server.status("DELETE", `/tasks/${b}`);
      yield* server.status("PATCH", `/tasks/${a}`, { focused: true });
      yield* server.status("POST", `/tasks/${b}/restore`);
      expect(yield* focused).toStrictEqual(["a"]);
    }),
  );

  describe("columns", () => {
    test.effect("are added after another, renamed, collapsed and moved", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const [board] = yield* server.boards;
        const todo = yield* server.column("To do");
        const doing = yield* server.column("Doing");
        const today = { id: newColumnId(), boardId: board?.id, title: "Today" };
        yield* server.status("POST", "/columns", { ...today, afterColumnId: todo });
        yield* server.status("PATCH", `/columns/${doing}`, { title: "Now", collapsed: true });
        const titles = server.columns.pipe(Effect.map((all) => all.map(({ title }) => title)));
        expect(yield* titles).toStrictEqual(["To do", "Today", "Now", "Archive"]);
        yield* server.status("PATCH", `/columns/${doing}`, { afterColumnId: null });
        expect(yield* titles).toStrictEqual(["Now", "To do", "Today", "Archive"]);
        expect((yield* server.columns)[0]?.collapsed).toBe(true);
      }),
    );

    test.effect("with tasks are only deleted once the tasks have somewhere to go", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const todo = yield* server.column("To do");
        const doing = yield* server.column("Doing");
        yield* server.addTask("a", todo);
        yield* server.addTask("b", doing);
        const deleted = yield* server.addTask("c", doing);
        yield* server.addTask("d", doing);
        yield* server.status("DELETE", `/tasks/${deleted}`);

        const remove = (moveTasksTo: unknown) =>
          server.status("DELETE", `/columns/${doing}`, { moveTasksTo });
        expect(yield* remove(null)).toBe(409);
        expect(yield* remove(doing)).toBe(409);
        expect(yield* remove(newColumnId())).toBe(409);
        expect(yield* remove(todo)).toBe(204);
        expect(yield* server.titlesIn(todo)).toBe("a b d");
        yield* server.status("POST", `/tasks/${deleted}/restore`);
        expect(yield* server.titlesIn(todo)).toBe("a b c d");
      }),
    );

    test.effect("for new and archived tasks can't be deleted", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const doing = yield* server.column("Doing");
        for (const title of ["To do", "Archive"]) {
          const url = `/columns/${yield* server.column(title)}`;
          expect(yield* server.status("DELETE", url, { moveTasksTo: doing })).toBe(409);
        }
      }),
    );
  });

  describe("boards", () => {
    test.effect("are added with their own columns, and deleted except for the last", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const [first] = yield* server.boards;
        const added = yield* server.read(BoardSchema, "POST", "/boards", {
          id: newBoardId(),
          title: "Home",
        });
        expect(yield* server.columns).toHaveLength(6);
        const id = yield* server.addTask("a", added.defaultColumnId);
        yield* server.status("PATCH", `/tasks/${id}`, { focused: true });

        expect(yield* server.status("DELETE", `/boards/${added.id}`)).toBe(204);
        expect(yield* server.boards).toStrictEqual([first]);
        expect(yield* server.columns).toHaveLength(3);
        expect(yield* server.tasks).toStrictEqual([]);
        expect(yield* server.move(id, added.archiveColumnId, null)).toBe(404);
        expect(yield* server.status("DELETE", `/boards/${first?.id}`)).toBe(409);
      }),
    );

    test.effect("only use their own columns, one for new tasks and another as the archive", () =>
      Effect.gen(function* () {
        const server = yield* startServer();
        const [board] = yield* server.boards;
        const other = yield* server.read(BoardSchema, "POST", "/boards", {
          id: newBoardId(),
          title: "Home",
        });
        const change = (body: unknown) => server.status("PATCH", `/boards/${board?.id}`, body);
        expect(yield* change({ defaultColumnId: other.defaultColumnId })).toBe(404);
        expect(yield* change({ defaultColumnId: board?.archiveColumnId })).toBe(409);
        expect(yield* change({ urlPattern: "javascript:{title}" })).toBe(400);
        expect(yield* change({ urlPattern: "obsidian://open?file={title}" })).toBe(200);
      }),
    );
  });

  test.effect("allows one tag per group, and keeps it on a task when it is renamed", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const [board] = yield* server.boards;
      expect(board?.tagGroups).toStrictEqual([]);
      const setGroups = (tagGroups: unknown) =>
        server.status("PATCH", `/boards/${board?.id}`, { tagGroups });
      const [errand, call] = [
        { id: newTagId(), title: "Errand", color: "gray" },
        { id: newTagId(), title: "Call", color: "red" },
      ];
      const where = { id: newTagGroupId(), title: "Where", tags: [errand, call] };
      expect(yield* setGroups([where])).toBe(200);
      const sameName = { id: newTagGroupId(), title: "Other", tags: [{ ...call, id: newTagId() }] };
      expect(yield* setGroups([where, sameName])).toBe(400);

      const todo = yield* server.column("To do");
      const id = yield* server.addTask("tagged", todo, { tagIds: [call.id] });
      const both = { tagIds: [call.id, errand.id] };
      expect(yield* server.status("PATCH", `/tasks/${id}`, both)).toBe(409);
      const added = { id: newTaskId(), title: "b", columnId: todo, notes: "", link: null };
      const refused = { ...added, snoozedUntil: null, ...both };
      expect(yield* server.status("POST", "/tasks", refused)).toBe(409);

      const renamed = { ...where, tags: [errand, { ...call, title: "Phone" }] };
      yield* setGroups([renamed]);
      expect((yield* server.boards)[0]?.tagGroups).toStrictEqual([renamed]);
      expect((yield* server.tasks).map(({ tagIds }) => tagIds)).toStrictEqual([[call.id]]);
    }),
  );

  test.effect("only accepts valid changes from the app itself", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const todo = yield* server.column("To do");
      const id = yield* server.addTask("a", todo);
      const change = (headers: object) =>
        server.send("PATCH", `/tasks/${id}`, { title: "b" }, headers);
      expect((yield* change({ "sec-fetch-site": "cross-site" })).status).toBe(403);
      expect((yield* change({ "content-type": "text/plain" })).status).toBe(403);
      expect(yield* server.status("PATCH", `/tasks/${id}`, { title: " " })).toBe(400);
      expect(yield* server.status("PATCH", `/tasks/${id}`, { rank: "a0" })).toBe(400);
      expect(yield* server.status("PATCH", `/tasks/${id}`, { link: "data:text/html,x" })).toBe(400);
      expect(yield* server.status("PATCH", "/tasks/nonsense", { title: "b" })).toBe(400);
      expect(yield* server.status("GET", "/nothing")).toBe(404);
      expect((yield* server.tasks)[0]?.title).toBe("a");
      expect(server.logged).toStrictEqual([]);
    }),
  );

  test.effect("tells every open browser that something changed", () =>
    Effect.gen(function* () {
      const server = yield* startServer();
      const todo = yield* server.column("To do");
      const listen = Effect.fnUntraced(function* () {
        const response = yield* server.send("GET", "/events");
        expect(response.headers.get("content-type")).toContain("text/event-stream");
        const reader = response.body?.pipeThrough(new TextDecoderStream()).getReader();
        yield* Effect.addFinalizer(() => Effect.promise(async () => await reader?.cancel()));
        return Effect.promise(async () => (await reader?.read())?.value);
      });
      const one = yield* listen();
      const two = yield* listen();
      expect(yield* one).toBe("data: changed\n\n");
      expect(yield* two).toBe("data: changed\n\n");
      yield* server.addTask("a", todo);
      expect(yield* one).toBe("data: changed\n\n");
      expect(yield* two).toBe("data: changed\n\n");
    }),
  );
});
