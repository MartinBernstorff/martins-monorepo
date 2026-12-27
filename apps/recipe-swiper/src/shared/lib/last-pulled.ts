import { z } from "zod";
import type { UserName } from "@/shared/api";
import { StorageKeySchema, storedValue } from "@/shared/lib/stored-value";

export const LastPulledNameSchema = z.enum([
  "meals",
  "skips",
  "additions",
  "shopping-lists",
  "groceries",
  "shopping-list-categories",
  "shopping-list-category-items",
]);
export type LastPulledName = z.infer<typeof LastPulledNameSchema>;

export function lastPulled<T>(name: LastPulledName, userName: UserName, schema: z.ZodType<T>) {
  const store = storedValue<T[] | null>(
    StorageKeySchema.parse(`swiper.lastPulled.${name}.${userName}`),
    z.array(schema).nullable(),
    null,
  );
  return {
    read: (): T[] | undefined => store.read() ?? undefined,
    write: (rows: T[]): T[] => {
      try {
        store.write(rows);
      } catch {
        store.remove();
      }
      return rows;
    },
  };
}
