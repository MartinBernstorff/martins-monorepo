import { useSyncExternalStore } from "react";
import { z } from "zod";

const PREFIX = "swiper.ai.";

export const AiCacheKeySchema = z.string().min(1).brand<"AiCacheKey">();
export type AiCacheKey = z.infer<typeof AiCacheKeySchema>;

export const AiCacheKindSchema = z
  .string()
  .regex(/^[a-z-]+$/u)
  .brand<"AiCacheKind">();
export type AiCacheKind = z.infer<typeof AiCacheKindSchema>;

export const AiCacheEntryCountSchema = z.number().int().nonnegative().brand<"AiCacheEntryCount">();
export type AiCacheEntryCount = z.infer<typeof AiCacheEntryCountSchema>;

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export async function aiCacheKey(
  kind: AiCacheKind,
  parts: readonly unknown[],
): Promise<AiCacheKey> {
  const bytes = new TextEncoder().encode(JSON.stringify(parts));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0"));
  return AiCacheKeySchema.parse(`${PREFIX}${kind}.${hex.join("")}`);
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function readAiCache<T>(key: AiCacheKey, schema: z.ZodType<T>): T | null {
  const raw = localStorage.getItem(key);
  if (raw === null) return null;
  const parsed = schema.safeParse(parseJson(raw));
  return parsed.success ? parsed.data : null;
}

export function writeAiCache(key: AiCacheKey, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    return;
  }
  notify();
}

function cacheKeys(): AiCacheKey[] {
  return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)).flatMap(
    (key) => (key?.startsWith(PREFIX) === true ? [AiCacheKeySchema.parse(key)] : []),
  );
}

export function clearAiCache(): void {
  for (const key of cacheKeys()) localStorage.removeItem(key);
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readCount(): AiCacheEntryCount {
  return AiCacheEntryCountSchema.parse(cacheKeys().length);
}

export function useAiCacheEntryCount(): AiCacheEntryCount {
  return useSyncExternalStore(subscribe, readCount);
}
