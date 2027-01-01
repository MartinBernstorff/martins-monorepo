"""Report errors to Sentry (project `anki-server` in org `martin-bernstorff`).

Only when SENTRY_DSN is set (nero sets it; local containers do not). Reports:
  - exceptions AnkiConnect turns into `internalError` (see `error_detail`);
  - idle syncs that still fail after their retries (see `idle_sync`);
  - uncaught exceptions, which Anki would otherwise show in a dialog nobody sees.

Reports carry the exception and its stack trace, without local variables: those hold the API
key, the sync key and card content. Nothing else is collected (no default integrations).
"""

import os

import sentry_sdk
from sentry_sdk.integrations.atexit import AtexitIntegration
from sentry_sdk.integrations.dedupe import DedupeIntegration
from sentry_sdk.integrations.excepthook import ExcepthookIntegration

from .log import log


def setup() -> None:
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn:
        log("error reporting: SENTRY_DSN not set; not reporting to Sentry")
        return
    sentry_sdk.init(
        dsn=dsn,
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        default_integrations=False,
        integrations=[ExcepthookIntegration(), DedupeIntegration(), AtexitIntegration()],
    )
    log("error reporting: reporting to Sentry")


def report_exception(exception: BaseException) -> None:
    """A no-op unless `setup` initialised Sentry."""
    sentry_sdk.capture_exception(exception)


def report_message(message: str) -> None:
    sentry_sdk.capture_message(message, level="error")
