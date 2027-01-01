import { NodeServices } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { TestClock, TestConsole } from "effect/testing";
import { z } from "zod";

import { startServer } from "../server/testing.ts";
import { snoozeText } from "../src/pages/board/model/snooze-time.ts";
import { runModo } from "./command.ts";
import { Modo } from "./modo.ts";

const NEW_YEAR = new Date(2027, 0, 1, 15, 30);

const start = Effect.fnUntraced(function* () {
  yield* TestClock.setTime(NEW_YEAR.getTime());
  const server = yield* startServer();
  const run = (...args: readonly string[]) =>
    runModo(args, Modo.layer("http://localhost", server.request));
  const modo = Effect.fnUntraced(function* (...args: readonly string[]) {
    yield* run(...args);
    const printed = z.string().parse((yield* TestConsole.logLines).at(-1));
    return z.json().parse(JSON.parse(printed));
  });
  const refusal = (...args: readonly string[]) =>
    run(...args).pipe(
      Effect.flip,
      Effect.map(({ message }) => message),
    );
  const titles = Effect.fnUntraced(function* (...args: readonly string[]) {
    const tasks = z
      .array(z.object({ title: z.string() }))
      .parse(yield* modo("task", "list", ...args));
    return tasks.map(({ title }) => title).join(" ");
  });
  return { server, modo, refusal, titles };
});

it.layer(NodeServices.layer)("the modo command", (test) => {
  describe("tasks", () => {
    test.effect("are created with a link, notes and a snooze", () =>
      Effect.gen(function* () {
        const { server, modo } = yield* start();
        const args = [
          "--link",
          "example.com/a",
          "--notes",
          "- one\n- two",
          "--snooze",
          "monday 9am",
        ];
        expect(yield* modo("task", "add", "Write", ...args)).toMatchObject({
          title: "Write",
          board: "Modo",
          column: "To do",
          link: "https://example.com/a",
          notes: "- one\n- two",
          isSnoozed: true,
        });
        const [task] = yield* server.tasks;
        expect(task?.snoozedUntil && snoozeText(task.snoozedUntil)).toBe("2027-01-04 09:00");
      }),
    );

    test.effect("change only in the given fields, and an empty text clears one", () =>
      Effect.gen(function* () {
        const { modo } = yield* start();
        yield* modo("task", "add", "a", "--link", "example.com", "--notes", "keep");
        yield* modo("task", "edit", "A", "--title", "b", "--snooze", "tomorrow");
        expect(yield* modo("task", "edit", "b", "--link", "", "--snooze", "")).toMatchObject({
          title: "b",
          link: null,
          snoozedUntil: null,
          notes: "keep",
        });
      }),
    );

    test.effect("leave focus when they are snoozed or archived", () =>
      Effect.gen(function* () {
        const { modo } = yield* start();
        yield* modo("task", "add", "a");
        const snooze = ["task", "edit", "a", "--snooze", "tomorrow"];
        const focus = ["task", "edit", "a", "--focus"];
        expect(yield* modo(...focus)).toMatchObject({ focused: true });
        expect(yield* modo(...snooze)).toMatchObject({ focused: false });
        expect(yield* modo(...focus)).toMatchObject({ focused: true });
        expect(yield* modo("task", "archive", "a")).toMatchObject({
          focused: false,
          column: "Archive",
        });
      }),
    );

    test.effect("move within and between columns and boards", () =>
      Effect.gen(function* () {
        const { modo, titles } = yield* start();
        for (const title of ["a", "b", "c"]) {
          yield* modo("task", "add", title);
        }
        yield* modo("task", "move", "c", "--top");
        expect(yield* titles()).toBe("c a b");
        yield* modo("task", "move", "c", "--after", "a");
        expect(yield* titles()).toBe("a c b");
        yield* modo("task", "move", "a");
        expect(yield* titles()).toBe("c b a");
        yield* modo("task", "move", "c", "--column", "doing");
        expect(yield* titles("--column", "Doing")).toBe("c");
        yield* modo("board", "add", "Work");
        expect(yield* modo("task", "move", "c", "--board", "work")).toMatchObject({
          board: "Work",
          column: "To do",
        });
      }),
    );

    test.effect("are listed without the archive, unless asked for", () =>
      Effect.gen(function* () {
        const { modo, titles } = yield* start();
        yield* modo("task", "add", "a", "--notes", "Milk");
        yield* modo("task", "add", "b");
        yield* modo("task", "archive", "b");
        expect(yield* titles()).toBe("a");
        expect(yield* titles("--all")).toBe("a b");
        expect(yield* titles("--column", "archive")).toBe("b");
        expect(yield* titles("--all", "--search", "milk")).toBe("a");
      }),
    );

    test.effect("come back after being deleted", () =>
      Effect.gen(function* () {
        const { server, modo, titles } = yield* start();
        yield* modo("task", "add", "a");
        const [task] = yield* server.tasks;
        yield* modo("task", "delete", "a");
        expect(yield* titles("--all")).toBe("");
        yield* modo("task", "restore", String(task?.id));
        expect(yield* titles()).toBe("a");
      }),
    );

    test.effect("are never guessed", () =>
      Effect.gen(function* () {
        const { server, modo, refusal } = yield* start();
        yield* modo("task", "add", "a");
        yield* modo("task", "add", "a");
        const [first] = yield* server.tasks;
        expect(yield* refusal("task", "delete", "a")).toContain(String(first?.id));
        expect(yield* refusal("task", "delete", "b")).toContain('There is no task "b"');
        expect(yield* refusal("task", "edit", String(first?.id))).toContain("Nothing to change");
        expect(yield* refusal("task", "add", "c", "--snooze", "nonsense")).toContain("not a time");
        expect(yield* refusal("task", "add", "c", "--link", "javascript:alert(1)")).toContain(
          "not a link",
        );
        expect(yield* server.tasks).toHaveLength(2);
      }),
    );

    test.effect("need a board when there are several", () =>
      Effect.gen(function* () {
        const { modo, refusal } = yield* start();
        yield* modo("board", "add", "Work");
        expect(yield* refusal("task", "add", "a")).toContain("--board");
        expect(yield* modo("task", "add", "a", "--board", "Work")).toMatchObject({ board: "Work" });
      }),
    );
  });

  test.effect("sets a board's tag groups, and a task's tags from them", () =>
    Effect.gen(function* () {
      const { modo, refusal } = yield* start();
      const setGroups = ["board", "edit", "modo", "--tags"];
      expect(yield* modo(...setGroups, "Where: Errand, Call; Priority: High")).toMatchObject({
        tagGroups: [
          { title: "Where", tags: [{ title: "Errand" }, { title: "Call" }] },
          { title: "Priority", tags: [{ title: "High" }] },
        ],
      });
      expect(yield* refusal(...setGroups, "Errand, Call")).toContain("Where: Errand, Call");
      expect(yield* modo("task", "add", "a", "--tags", "errand, high")).toMatchObject({
        tags: ["Errand", "High"],
      });
      const edit = ["task", "edit", "a"];
      expect(yield* modo(...edit, "--notes", "x")).toMatchObject({ tags: ["Errand", "High"] });
      expect(yield* refusal(...edit, "--tags", "cal")).toContain("Priority: High");
      expect(yield* refusal(...edit, "--tags", "call, errand")).toContain(
        "only one tag from Where",
      );
      yield* modo("board", "edit-tag", "errand", "--title", "Shop", "--color", "blue");
      expect(yield* modo(...setGroups, "Priority: High; Where: Call, Shop")).toMatchObject({
        tagGroups: [
          { tags: [{ color: "gray" }] },
          { tags: [{ color: "gray" }, { color: "blue" }] },
        ],
      });
      expect(yield* modo(...edit, "--notes", "y")).toMatchObject({ tags: ["High", "Shop"] });
      expect(yield* modo(...edit, "--tags", "")).toMatchObject({ tags: [] });
    }),
  );

  test.effect("changes a board's settings", () =>
    Effect.gen(function* () {
      const { modo, refusal } = yield* start();
      const pattern = "obsidian://open?file={title}";
      const settings = ["--title", "Home", "--url-pattern", pattern, "--new-tasks-column", "doing"];
      expect(yield* modo("board", "edit", "modo", ...settings)).toMatchObject({
        title: "Home",
        urlPattern: pattern,
        newTasksColumn: "Doing",
        archiveColumn: "Archive",
      });
      expect(yield* refusal("board", "edit", "home", "--archive-column", "doing")).toContain(
        "New tasks can't start in the archive",
      );
    }),
  );

  test.effect("creates, changes and deletes columns", () =>
    Effect.gen(function* () {
      const { server, modo, refusal } = yield* start();
      const columns = server.columns.pipe(
        Effect.map((all) => all.map(({ title }) => title).join(", ")),
      );
      yield* modo("column", "add", "Later", "--after", "To do");
      expect(yield* columns).toBe("To do, Later, Doing, Archive");
      yield* modo("column", "edit", "later", "--title", "Soon", "--after", "", "--collapsed");
      expect(yield* columns).toBe("Soon, To do, Doing, Archive");
      yield* modo("task", "add", "a", "--column", "soon");
      expect(yield* refusal("column", "delete", "soon")).toContain("--move-tasks-to");
      yield* modo("column", "delete", "soon", "--move-tasks-to", "doing");
      expect(yield* columns).toBe("To do, Doing, Archive");
      expect(yield* modo("task", "edit", "a", "--notes", "x")).toMatchObject({ column: "Doing" });
    }),
  );
});
