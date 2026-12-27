import { useSyncExternalStore } from "react";
import { z } from "zod";
import { StorageKeySchema, storedValue, type StoredValue } from "@/shared/lib/stored-value";
import type { UserName } from "./schemas";

export const AnthropicApiKeySchema = z
  .string()
  .trim()
  .startsWith("sk-ant-", "Anthropic API keys start with sk-ant-")
  .brand<"AnthropicApiKey">();
export type AnthropicApiKey = z.infer<typeof AnthropicApiKeySchema>;

const stores = new Map<UserName, StoredValue<AnthropicApiKey | null>>();

function storedKey(userName: UserName): StoredValue<AnthropicApiKey | null> {
  const existing = stores.get(userName);
  if (existing) return existing;
  const created = storedValue<AnthropicApiKey | null>(
    StorageKeySchema.parse(`swiper.anthropicApiKey.${userName}`),
    AnthropicApiKeySchema.nullable(),
    null,
  );
  stores.set(userName, created);
  return created;
}

export function readAnthropicApiKey(userName: UserName): AnthropicApiKey | null {
  return storedKey(userName).read();
}

export function useAnthropicApiKey(userName: UserName): AnthropicApiKey | null {
  const store = storedKey(userName);
  return useSyncExternalStore(store.subscribe, store.read);
}

export function saveAnthropicApiKey(userName: UserName, key: AnthropicApiKey): void {
  storedKey(userName).write(key);
}

export function clearAnthropicApiKey(userName: UserName): void {
  storedKey(userName).remove();
}
