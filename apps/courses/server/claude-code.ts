import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { z } from "zod";

const TIMEOUT_MS = 600_000;
const ERROR_TAIL = 500;

const ResultSchema = z.object({ is_error: z.boolean(), result: z.string() });

export type AskClaude = (request: { system: string; prompt: string }) => Promise<string>;

function environmentWithoutApiKeys() {
  const { ANTHROPIC_API_KEY: _key, ANTHROPIC_AUTH_TOKEN: _token, ...environment } = process.env;
  return environment;
}

async function run(command: string, args: readonly string[], input: string, cwd: string) {
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  const child = spawn(command, args, {
    cwd,
    env: environmentWithoutApiKeys(),
    stdio: ["pipe", "pipe", "pipe"],
    timeout: TIMEOUT_MS,
  });
  let output = "";
  let errors = "";
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    output += chunk;
  });
  child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    errors += chunk;
  });
  child.on("error", reject);
  child.stdin.on("error", reject);
  child.on("close", (code) => {
    if (code === 0) {
      resolve(output);
    } else {
      const detail = (errors || output).slice(-ERROR_TAIL);
      reject(new Error(`Claude Code stopped with code ${code ?? "none"}: ${detail}`));
    }
  });
  child.stdin.end(input);
  return await promise;
}

export function createClaudeCode({
  command,
  model,
}: {
  command: string;
  model: string;
}): AskClaude {
  return async ({ system, prompt }) => {
    const directory = await mkdtemp(path.join(tmpdir(), "courses-"));
    try {
      const output = await run(
        command,
        [
          "--print",
          "--restricted",
          "--strict-mcp-config",
          "--disable-slash-commands",
          "--no-session-persistence",
          "--tools",
          "",
          "--output-format",
          "json",
          "--model",
          model,
          "--effort",
          "medium",
          "--system-prompt",
          system,
        ],
        prompt,
        directory,
      );
      const { is_error: isError, result } = ResultSchema.parse(JSON.parse(output));
      if (isError) {
        throw new Error(`Claude Code reported an error: ${result.slice(0, ERROR_TAIL)}`);
      }
      return result;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
}
