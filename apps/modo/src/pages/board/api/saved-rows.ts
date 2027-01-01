import { z } from "zod";

const KEY_PREFIX = "modo:saved:";

export function savedRows<S extends z.ZodType>(name: "boards" | "columns" | "tasks", schema: S) {
  const key = `${KEY_PREFIX}${name}`;
  return {
    read() {
      try {
        return (
          z.array(schema).safeParse(JSON.parse(localStorage.getItem(key) ?? "null")).data ?? null
        );
      } catch {
        return null;
      }
    },
    save(rows: readonly z.infer<S>[]) {
      try {
        localStorage.setItem(key, JSON.stringify(rows));
      } catch {
        localStorage.removeItem(key);
      }
    },
  };
}
