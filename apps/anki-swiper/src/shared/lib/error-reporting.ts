import * as Sentry from "@sentry/react";

const DSN =
  "https://286ceff8d71aa4031fa65784bdfac446@o4508580437032960.ingest.us.sentry.io/4512315546206208";

export function initErrorReporting(): void {
  Sentry.init({
    dsn: DSN,
    enabled: import.meta.env.PROD,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [] },
    defaultIntegrations: false,
    integrations: [
      Sentry.globalHandlersIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.dedupeIntegration(),
      Sentry.functionToStringIntegration(),
      Sentry.eventFiltersIntegration(),
    ],
  });
}

export function reportRenderError(
  error: unknown,
  { componentStack }: { componentStack?: string | undefined },
): void {
  Sentry.captureReactException(error, componentStack === undefined ? {} : { componentStack });
}

export function reportError(error: unknown): void {
  Sentry.captureException(error);
}
