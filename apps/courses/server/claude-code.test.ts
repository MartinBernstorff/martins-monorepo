import { NodeServices } from "@effect/platform-node";
import { expect, it } from "@effect/vitest";
import { Effect, FileSystem, Layer, Path } from "effect";

import { ClaudeCode } from "./claude-code.ts";
import { PngSchema } from "./illustration.ts";
import type { Png } from "./illustration.ts";

const askFake = Effect.fnUntraced(function* (script: string, image?: Png) {
  const fs = yield* FileSystem.FileSystem;
  const paths = yield* Path.Path;
  const directory = yield* fs.makeTempDirectoryScoped({ prefix: "fake-claude-" });
  const command = paths.join(directory, "claude");
  yield* fs.writeFileString(command, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  const services = yield* Layer.build(ClaudeCode.layer({ command, model: "a-model" }));
  return yield* ClaudeCode.pipe(
    Effect.flatMap(({ ask }) =>
      ask({ system: "Teach.", prompt: "Write é.", ...(image === undefined ? {} : { image }) }),
    ),
    Effect.provide(services),
  );
});

it.layer(NodeServices.layer, { excludeTestServices: true })("Claude Code", (test) => {
  test.effect("gets the prompt on its input and answers with its result", () =>
    Effect.gen(function* () {
      const answer = yield* askFake(
        `printf '{"is_error":false,"result":"%s"}' "$(cat) $(echo "$@" | grep -o 'a-model')"`,
      );
      expect(answer).toBe("Write é. a-model");
    }),
  );

  test.effect("can be shown an image, and then answers in several lines", () =>
    Effect.gen(function* () {
      const answer = yield* askFake(
        `seen=$(grep -c '"data":"iVBORw=="'); echo '{"type":"system"}'; echo '{"type":"result","is_error":false,"result":"'$seen'"}'`,
        PngSchema.parse("iVBORw=="),
      );
      expect(answer).toBe("1");
    }),
  );

  test.effect("never sees an API key, so the plan is used", () =>
    Effect.gen(function* () {
      process.env["ANTHROPIC_API_KEY"] = "secret";
      yield* Effect.addFinalizer(() => Effect.sync(() => delete process.env["ANTHROPIC_API_KEY"]));
      const answer = yield* askFake(
        `cat >/dev/null; printf '{"is_error":false,"result":"key:%s"}' "$ANTHROPIC_API_KEY"`,
      );
      expect(answer).toBe("key:");
    }),
  );

  test.effect.each([
    [
      "exits with an error",
      "cat >/dev/null; echo 'not logged in' >&2; exit 3",
      "code 3: not logged in",
    ],
    [
      "reports an error",
      `cat >/dev/null; echo '{"is_error":true,"result":"limit"}'`,
      "error: limit",
    ],
  ] as const)("fails with the reason when it %s", ([, script, reason]) =>
    Effect.gen(function* () {
      const error = yield* askFake(script).pipe(Effect.flip);
      expect(error.message).toContain(reason);
    }),
  );
});
