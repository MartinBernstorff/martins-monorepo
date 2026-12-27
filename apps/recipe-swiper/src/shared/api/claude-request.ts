import type { BetaToolUnion } from "@anthropic-ai/sdk/resources/beta/messages";
import { z } from "zod";
import type { AnthropicApiKey } from "./anthropic-key";

export const ClaudeModelSchema = z.enum(["claude-sonnet-5-5", "claude-haiku-5-5"]);
export type ClaudeModel = z.infer<typeof ClaudeModelSchema>;

export const ClaudePromptSchema = z.string().trim().min(1).brand<"ClaudePrompt">();
export type ClaudePrompt = z.infer<typeof ClaudePromptSchema>;

export class ClaudeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ClaudeError";
  }
}

export type ClaudeRequest<Output extends z.ZodType> = {
  apiKey: AnthropicApiKey;
  model?: ClaudeModel;
  system: ClaudePrompt;
  user: ClaudePrompt;
  schema: Output;
  tools?: BetaToolUnion[] | undefined;
  signal?: AbortSignal | undefined;
};
