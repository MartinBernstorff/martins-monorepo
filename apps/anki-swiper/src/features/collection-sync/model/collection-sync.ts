import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  ankiFailureKind,
  createAnkiClient,
  isBlockingFailure,
  rpcErrorType,
  type AnkiConnection,
} from "@/shared/api";
import { debugLog, DebugMessageSchema, type DebugMessage } from "@/shared/lib/debug-log";
import { reportError } from "@/shared/lib/error-reporting";

const SyncNoticeSchema = z.string().min(1).brand<"SyncNotice">();
export type SyncNotice = z.infer<typeof SyncNoticeSchema>;

const SyncTriggerSchema = z.enum(["deckListOpened", "sessionEnded", "userRequested"]);
export type SyncTrigger = z.infer<typeof SyncTriggerSchema>;

export type SyncStatus =
  | { state: "idle" }
  | { state: "syncing" }
  | { state: "failed"; notice: SyncNotice };

const SyncResultSchema = z.enum(["synced", "notStarted", "failed"]);
export type SyncResult = z.infer<typeof SyncResultSchema>;

const SessionProgressSchema = z.enum(["reviewing", "finished"]);
export type SessionProgress = z.infer<typeof SessionProgressSchema>;

const IDLE: SyncStatus = { state: "idle" };
const SYNCING: SyncStatus = { state: "syncing" };

let status: SyncStatus = IDLE;
const listeners = new Set<() => void>();

function setStatus(next: SyncStatus): void {
  status = next;
  for (const listener of listeners) listener();
}

function trace(message: DebugMessage): void {
  debugLog("sync", message);
}

function failureNotice(error: unknown): SyncNotice {
  switch (rpcErrorType(error)) {
    case "authenticationRequired": {
      return SyncNoticeSchema.parse("Sync failed: Anki is not logged in to AnkiWeb.");
    }
    case "cancelled": {
      return SyncNoticeSchema.parse("Sync was cancelled in Anki.");
    }
    default: {
      break;
    }
  }
  switch (ankiFailureKind(error)) {
    case "unreachable": {
      return SyncNoticeSchema.parse("Sync failed: can't reach Anki.");
    }
    case "unauthorized": {
      return SyncNoticeSchema.parse("Sync failed: AnkiConnect rejected the API key.");
    }
    case "timeout": {
      return SyncNoticeSchema.parse("Sync did not finish in time.");
    }
    default: {
      return SyncNoticeSchema.parse(
        `Sync failed: ${error instanceof Error && error.message !== "" ? error.message : "unknown error"}`,
      );
    }
  }
}

export async function requestSync(
  connection: AnkiConnection,
  trigger: SyncTrigger,
): Promise<SyncResult> {
  if (status.state === "syncing") return "notStarted";
  trace(DebugMessageSchema.parse(`sync started (${trigger})`));
  setStatus(SYNCING);
  try {
    await createAnkiClient(connection).sync();
    trace(DebugMessageSchema.parse("sync finished"));
    setStatus(IDLE);
    return "synced";
  } catch (error) {
    if (rpcErrorType(error) === "busy") {
      trace(DebugMessageSchema.parse("sync skipped: Anki is busy"));
      setStatus(IDLE);
      return "notStarted";
    }
    const notice = failureNotice(error);
    trace(DebugMessageSchema.parse(notice));
    if (!isBlockingFailure(error)) reportError(error);
    setStatus({ state: "failed", notice });
    return "failed";
  }
}

export function useSyncWhenSessionEnds(
  connection: AnkiConnection,
  progress: SessionProgress,
): void {
  const { address, apiKey } = connection;
  useEffect(() => {
    if (progress === "finished") void requestSync({ address, apiKey }, "sessionEnded");
  }, [address, apiKey, progress]);
  useEffect(
    () => () => {
      void requestSync({ address, apiKey }, "sessionEnded");
    },
    [address, apiKey],
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function read(): SyncStatus {
  return status;
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(subscribe, read);
}
