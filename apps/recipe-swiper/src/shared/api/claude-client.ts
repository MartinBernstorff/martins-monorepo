import Anthropic, {
  APIConnectionError,
  APIError,
  APIUserAbortError,
  AuthenticationError,
  PermissionDeniedError,
  RateLimitError,
} from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaContentBlock, BetaMessageParam } from "@anthropic-ai/sdk/resources/beta/messages";
import type { z } from "zod";
import { ClaudeAbortError } from "./claude-abort-error";
import { ClaudeError, type ClaudeRequest } from "./claude-request";

function errorMessage(error: unknown): string {
  if (error instanceof AuthenticationError)
    return "Anthropic rejected the API key. Check it in Settings.";
  if (error instanceof PermissionDeniedError)
    return "The API key is not allowed to use Claude. Check it in the Anthropic Console.";
  if (error instanceof RateLimitError)
    return "Rate limited by Anthropic, or the key's spend limit is reached. Try again later.";
  if (error instanceof APIConnectionError)
    return "Could not reach Anthropic. Check your connection.";
  if (error instanceof APIError)
    return `Anthropic returned an error${error.status === undefined ? "" : ` (${error.status})`}.`;
  return "Claude call failed.";
}

const MAX_RESUMES = 4;

function answerText(content: BetaContentBlock[]): string | null {
  return content.findLast((block) => block.type === "text")?.text ?? null;
}

export async function requestClaude<Output extends z.ZodType>({
  apiKey,
  model = "claude-sonnet-5-5",
  system,
  user,
  schema,
  tools,
  signal,
}: ClaudeRequest<Output>): Promise<z.infer<Output>> {
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
  const format = betaZodOutputFormat(schema);
  const messages: BetaMessageParam[] = [{ role: "user", content: user }];
  for (let resumes = 0; ; resumes += 1) {
    let response;
    try {
      // oxlint-disable-next-line no-await-in-loop
      response = await client.beta.messages.create(
        {
          model,
          max_tokens: 16_000,
          output_config: { effort: "low", format },
          ...(model === "claude-sonnet-5-5"
            ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const }
            : {}),
          system,
          messages,
          ...(tools === undefined ? {} : { tools }),
        },
        { signal },
      );
    } catch (error) {
      if (error instanceof APIUserAbortError) throw new ClaudeAbortError();
      throw new ClaudeError(errorMessage(error));
    }
    if (response.stop_reason === "pause_turn") {
      if (resumes >= MAX_RESUMES) throw new ClaudeError("Claude took too many steps. Try again.");
      messages.push({ role: "assistant", content: response.content });
      continue;
    }
    if (response.stop_reason === "refusal") throw new ClaudeError("Claude declined the request.");
    if (response.stop_reason === "max_tokens")
      throw new ClaudeError("Claude's answer was too long and got cut off.");
    const text = answerText(response.content);
    if (text === null) throw new ClaudeError("Claude did not answer.");
    try {
      return format.parse(text);
    } catch {
      throw new ClaudeError("Claude's answer did not have the expected shape.");
    }
  }
}
