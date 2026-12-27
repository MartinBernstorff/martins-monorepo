export class ClaudeAbortError extends Error {
  constructor() {
    super("The Claude call was cancelled.");
    this.name = "ClaudeAbortError";
  }
}
