"""Say what went wrong when AnkiConnect fails with `internalError`.

AnkiConnect turns any exception it does not expect (e.g. Anki's `not at top of queue` when
a card other than the next one is answered) into `internalError` with the message "Internal
API error.", and drops the exception. This wraps AnkiConnect's `error_record`, which builds
the JSON-RPC error for every reply, batch item and operation, so that for such exceptions:
  - the traceback goes to the container log, and to Sentry (see `error_reporting`);
  - the reply's message names the exception, e.g. "Internal API error (InvalidInput: not at
    top of queue).", and `data.details.exception` holds its type.
Errors AnkiConnect raises on purpose (`ApiError`) are unchanged.

Anki's exception messages describe the failed operation; they do not contain credentials.
"""

import sys
import traceback
from typing import Any

from aqt import gui_hooks

from .error_reporting import report_exception
from .log import log

# The add-on's folder name in the image (see the Dockerfile).
_ANKICONNECT_MODULE = "AnkiConnect"
# Modules that call `error_record`. `services` imports it by name, so it is replaced there
# too; `runtime` imports it from `protocol` at call time.
_CALLERS = ("protocol", "services")


def _patch() -> bool:
    protocol = sys.modules.get(f"{_ANKICONNECT_MODULE}.protocol")
    if protocol is None:
        return False
    original = protocol.error_record
    if getattr(original, "_anki_swiper_detailed", False):
        return True
    api_error = protocol.ApiError

    def error_record(exception: BaseException) -> Any:
        record = original(exception)
        if isinstance(exception, api_error):
            return record
        name = type(exception).__name__
        log("AnkiConnect internal error:\n" + "".join(traceback.format_exception(exception)).rstrip())
        report_exception(exception)
        detail = f"{name}: {exception}" if str(exception) else name
        record["message"] = f"Internal API error ({detail})."
        record["data"] = {**record.get("data", {}), "details": {"exception": name}}
        return record

    error_record._anki_swiper_detailed = True  # type: ignore[attr-defined]
    for caller in _CALLERS:
        module = sys.modules.get(f"{_ANKICONNECT_MODULE}.{caller}")
        if module is not None:
            module.error_record = error_record
    log("internal errors are logged and named in AnkiConnect's replies")
    return True


def _patch_after_addons_load() -> None:
    if not _patch():
        log(f"WARNING: add-on {_ANKICONNECT_MODULE!r} not loaded; internal errors not detailed")


def setup() -> None:
    # Add-ons load in folder-name order, so AnkiConnect is normally loaded already. If not,
    # patch once the main window has loaded all add-ons.
    if not _patch():
        gui_hooks.main_window_did_init.append(_patch_after_addons_load)
