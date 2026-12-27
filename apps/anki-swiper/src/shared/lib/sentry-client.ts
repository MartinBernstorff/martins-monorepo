import {
  addBreadcrumb,
  captureException,
  captureReactException,
  dedupeIntegration,
  eventFiltersIntegration,
  functionToStringIntegration,
  globalHandlersIntegration,
  init,
  linkedErrorsIntegration,
} from "@sentry/react";

const DSN =
  "https://286ceff8d71aa4031fa65784bdfac446@o4508580437032960.ingest.us.sentry.io/4512315546206208";

export function startSentry() {
  init({
    dsn: DSN,
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [] },
    defaultIntegrations: false,
    integrations: [
      globalHandlersIntegration(),
      linkedErrorsIntegration(),
      dedupeIntegration(),
      functionToStringIntegration(),
      eventFiltersIntegration(),
    ],
  });
  return { addBreadcrumb, captureException, captureReactException };
}

export type SentryClient = ReturnType<typeof startSentry>;
