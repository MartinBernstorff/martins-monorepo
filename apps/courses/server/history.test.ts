import { execFileSync } from "node:child_process";

import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { CourseIdSchema, MissionSchema } from "@martins-monorepo/course-format";
import { Context, Effect, Exit, FileSystem, Layer, Logger, Path } from "effect";

import { CourseHistory } from "./history.ts";
import { CourseStore } from "./store.ts";

const FLOW = CourseIdSchema.parse("flow");
const COURSE = JSON.stringify({ title: "Flow", mission: "Learn flow.", topics: [] });

const git = (cwd: string, ...args: readonly string[]) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

const setUp = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped({ prefix: "courses-history-" });
  const remote = paths.join(root, "remote.git");
  git(root, "init", "--quiet", "--bare", "--initial-branch=main", remote);
  const clone = (name: string) => {
    git(root, "clone", "--quiet", remote, name);
    const directory = paths.join(root, name);
    git(directory, "config", "user.name", "Test");
    git(directory, "config", "user.email", "test@example.com");
    return directory;
  };
  const laptop = clone("laptop");
  const write = (directory: string, file: string, content: string) =>
    fs
      .makeDirectory(paths.dirname(paths.join(directory, file)), { recursive: true })
      .pipe(Effect.andThen(fs.writeFileString(paths.join(directory, file), content)));
  const publish = (file: string, content: string) =>
    write(laptop, file, content).pipe(
      Effect.andThen(
        Effect.sync(() => {
          git(laptop, "add", "--all");
          git(laptop, "commit", "--quiet", "--message", "From the laptop");
          git(laptop, "push", "--quiet", "origin", "HEAD:main");
        }),
      ),
    );
  yield* publish("flow/course.json", COURSE);
  const server = clone("server");
  const services = yield* Layer.build(
    CourseStore.layer(server).pipe(
      Layer.provideMerge(CourseHistory.git(server)),
      Layer.provideMerge(Logger.layer([])),
    ),
  );
  const store = Context.get(services, CourseStore);
  return {
    server,
    remote,
    write,
    publish,
    sync: Context.get(services, CourseHistory).sync,
    changeMission: (mission: string) =>
      store.changeCourse(FLOW, { mission: MissionSchema.parse(mission) }),
    published: (file: string) => git(remote, "show", `main:${file}`),
    log: (directory: string) => git(directory, "log", "--format=%s", "main").split("\n"),
  };
});

it.layer(NodeServices.layer)("the history of the courses", (test) => {
  test.effect("pushes a change without being asked", () =>
    Effect.gen(function* () {
      const { changeMission, log, remote } = yield* setUp;
      yield* changeMission("Mine.");
      yield* Effect.promise(async () => {
        await expect
          .poll(() => log(remote)[0], { timeout: 4000 })
          .toBe("Change the mission in flow");
      });
    }),
  );

  test.effect("commits nothing when a change leaves the files as they were", () =>
    Effect.gen(function* () {
      const { changeMission, log, server } = yield* setUp;
      yield* changeMission("Mine.");
      yield* changeMission("Mine.");
      expect(log(server)).toStrictEqual(["Change the mission in flow", "From the laptop"]);
    }),
  );

  test.effect("combines changes made elsewhere with changes and hand edits made here", () =>
    Effect.gen(function* () {
      const { changeMission, publish, published, server, sync, write } = yield* setUp;
      yield* publish("flow/sources/new.md", "New source");
      yield* changeMission("Mine.");
      yield* write(server, "flow/sources/hand.md", "By hand");
      yield* sync;
      expect(git(server, "show", "HEAD:flow/sources/new.md")).toBe("New source");
      expect(published("flow/sources/hand.md")).toBe("By hand");
      expect(published("flow/progress.json")).toContain("Mine.");
    }),
  );

  test.effect("keeps the version here when both sides changed the same lines", () =>
    Effect.gen(function* () {
      const { changeMission, publish, server, sync } = yield* setUp;
      yield* publish("flow/progress.json", '{ "mission": "Theirs.", "topics": {} }\n');
      yield* changeMission("Mine.");
      expect(Exit.isFailure(yield* Effect.exit(sync))).toBe(true);
      expect(git(server, "show", "HEAD:flow/progress.json")).toContain("Mine.");
      expect(git(server, "status", "--porcelain")).toBe("");
      expect(git(server, "branch", "--show-current")).toBe("main");
    }),
  );
});
