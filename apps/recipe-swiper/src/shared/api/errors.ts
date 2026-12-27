export class RecipeKeeperError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null) {
    super(message);
    this.name = "RecipeKeeperError";
    this.status = status;
  }
}
