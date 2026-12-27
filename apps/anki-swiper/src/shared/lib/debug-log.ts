import { useSyncExternalStore } from "react";
import { z } from "zod";
import { reportBreadcrumb } from "./error-reporting";
import { epochNow, type EpochMs } from "./time";

const DebugTopicSchema = z.enum(["rpc", "review", "card", "sync"]);
export type DebugTopic = z.infer<typeof DebugTopicSchema>;

export const DebugMessageSchema = z.string().brand<"DebugMessage">();
export type DebugMessage = z.infer<typeof DebugMessageSchema>;

export type DebugEntry = { at: EpochMs; topic: DebugTopic; message: DebugMessage };

const MAX_ENTRIES = 500;

let entries: readonly DebugEntry[] = [];
const listeners = new Set<() => void>();

let notifyScheduled = false;

export function debugLog(topic: DebugTopic, message: DebugMessage): void {
  const entry = { at: epochNow(), topic, message };
  reportBreadcrumb({ category: topic, message, level: "info", timestamp: entry.at / 1000 });
  entries = [...entries.slice(-(MAX_ENTRIES - 1)), entry];
  if (notifyScheduled) return;
  notifyScheduled = true;
  queueMicrotask(() => {
    notifyScheduled = false;
    for (const listener of listeners) listener();
  });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(): readonly DebugEntry[] {
  return entries;
}

export function useDebugLog(): readonly DebugEntry[] {
  return useSyncExternalStore(subscribe, read);
}

const DebugLineSchema = z.string().brand<"DebugLine">();
export type DebugLine = z.infer<typeof DebugLineSchema>;

export function formatDebugEntry(entry: DebugEntry): DebugLine {
  const time = new Date(entry.at).toISOString().slice(11, 23);
  return DebugLineSchema.parse(`${time} ${entry.topic} ${entry.message}`);
}
