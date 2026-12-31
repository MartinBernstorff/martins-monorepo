import type { Env } from "./hall.ts";

export { Hall } from "./hall.ts";

export default {
  fetch: (request, env) => env.HALL.get(env.HALL.idFromName("hall")).fetch(request),
} satisfies ExportedHandler<Env>;
