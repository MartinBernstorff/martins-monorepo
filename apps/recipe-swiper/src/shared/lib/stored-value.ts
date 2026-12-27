import { z } from "zod";

export const StorageKeySchema = z.string().min(1).brand<"StorageKey">();
export type StorageKey = z.infer<typeof StorageKeySchema>;

function parseStoredJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export type StoredValue<T> = {
  read: () => T;
  write: (value: T) => void;
  remove: () => void;
  subscribe: (listener: () => void) => () => void;
};

export function storedValue<T>(key: StorageKey, schema: z.ZodType<T>, fallback: T): StoredValue<T> {
  let cachedRaw: string | null = null;
  let cached = fallback;
  const listeners = new Set<() => void>();

  function notify(): void {
    for (const listener of listeners) listener();
  }

  return {
    read: () => {
      const raw = localStorage.getItem(key);
      if (raw === cachedRaw) return cached;
      cachedRaw = raw;
      const parsed = raw === null ? null : schema.safeParse(parseStoredJson(raw));
      cached = parsed?.success ? parsed.data : fallback;
      return cached;
    },
    write: (value) => {
      localStorage.setItem(key, JSON.stringify(value));
      notify();
    },
    remove: () => {
      localStorage.removeItem(key);
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      const onStorage = (event: StorageEvent) => {
        if (event.key === key || event.key === null) listener();
      };
      globalThis.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        globalThis.removeEventListener("storage", onStorage);
      };
    },
  };
}
