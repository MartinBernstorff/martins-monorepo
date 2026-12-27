import type { z } from "zod";
import { ClaudeAbortError } from "./claude-abort-error";
import { ClaudeError, type ClaudeRequest } from "./claude-request";

async function loadClient() {
  try {
    return await import("./claude-client");
  } catch {
    throw new ClaudeError("Could not load the AI features. Check your connection.");
  }
}

export async function askClaude<Output extends z.ZodType>(
  request: ClaudeRequest<Output>,
): Promise<z.infer<Output>> {
  const { requestClaude } = await loadClient();
  return requestClaude(request);
}

export function isClaudeAbort(error: unknown): boolean {
  return error instanceof ClaudeAbortError;
}
