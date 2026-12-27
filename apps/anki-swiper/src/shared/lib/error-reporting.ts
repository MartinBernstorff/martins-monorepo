import type { Breadcrumb } from "@sentry/react";
import type { SentryClient } from "./sentry-client";

type Report = (sentry: SentryClient) => void;

type Reporting =
  | { state: "off" }
  | { state: "loading"; queued: readonly Report[] }
  | { state: "ready"; sentry: SentryClient };

const MAX_QUEUED = 200;

let reporting: Reporting = import.meta.env.PROD
  ? { state: "loading", queued: [] }
  : { state: "off" };

function send(report: Report): void {
  if (reporting.state === "ready") report(reporting.sentry);
  if (reporting.state !== "loading") return;
  reporting = { state: "loading", queued: [...reporting.queued, report].slice(-MAX_QUEUED) };
}

function reportUnhandled(error: unknown): void {
  send((sentry) => {
    sentry.captureException(error, { mechanism: { type: "generic", handled: false } });
  });
}

function onEarlyError(event: ErrorEvent): void {
  reportUnhandled(event.error ?? event.message);
}

function onEarlyRejection(event: PromiseRejectionEvent): void {
  reportUnhandled(event.reason);
}

function stopListening(): void {
  globalThis.removeEventListener("error", onEarlyError);
  globalThis.removeEventListener("unhandledrejection", onEarlyRejection);
}

async function loadSentry(): Promise<void> {
  try {
    const { startSentry } = await import("./sentry-client");
    const queued = reporting.state === "loading" ? reporting.queued : [];
    stopListening();
    const sentry = startSentry();
    reporting = { state: "ready", sentry };
    for (const report of queued) report(sentry);
  } catch {
    stopListening();
    reporting = { state: "off" };
  }
}

export function initErrorReporting(): void {
  if (reporting.state === "off") return;
  globalThis.addEventListener("error", onEarlyError);
  globalThis.addEventListener("unhandledrejection", onEarlyRejection);
  globalThis.addEventListener("load", () => void loadSentry(), { once: true });
}

export function reportBreadcrumb(breadcrumb: Breadcrumb): void {
  send((sentry) => {
    sentry.addBreadcrumb(breadcrumb);
  });
}

export function reportRenderError(
  error: unknown,
  { componentStack }: { componentStack?: string | undefined },
): void {
  send((sentry) => {
    sentry.captureReactException(error, componentStack === undefined ? {} : { componentStack });
  });
}

export function reportError(error: unknown): void {
  send((sentry) => {
    sentry.captureException(error);
  });
}
