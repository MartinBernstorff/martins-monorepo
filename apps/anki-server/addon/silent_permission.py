"""Answer `access.requestPermission` without ever opening a dialog.

AnkiConnect answers a permission request from an origin outside `webCorsOriginList` by
opening a QMessageBox and waiting for a click. Nobody can click on the server, and the
request needs no API key, so every such request would leave a hidden dialog behind. This
replaces `AnkiConnect.permission` (shared by `access.requestPermission` and the legacy
`requestPermission`) so that unlisted origins are denied immediately. Allowed origins keep
AnkiConnect's normal answer.
"""

import sys
from typing import Any

from aqt import gui_hooks

from .log import log

# The add-on's folder name in the image (see the Dockerfile).
_ANKICONNECT_MODULE = "AnkiConnect"


def _patch() -> bool:
    module = sys.modules.get(_ANKICONNECT_MODULE)
    ankiconnect = getattr(module, "AnkiConnect", None)
    if ankiconnect is None:
        return False
    original = ankiconnect.permission
    if getattr(original, "_anki_swiper_silent", False):
        return True

    def permission(self: Any, origin: str, allowed: bool) -> Any:
        if allowed:
            return original(self, origin, allowed)
        log(f"denied requestPermission from unlisted origin {origin!r}")
        return {"permission": "denied"}

    permission._anki_swiper_silent = True  # type: ignore[attr-defined]
    ankiconnect.permission = permission
    log("requestPermission denies unlisted origins without a dialog")
    return True


def _patch_after_addons_load() -> None:
    if not _patch():
        log(f"WARNING: add-on {_ANKICONNECT_MODULE!r} not loaded; requestPermission not patched")


def setup() -> None:
    # Add-ons load in folder-name order, so AnkiConnect is normally loaded already. If not,
    # patch once the main window has loaded all add-ons.
    if not _patch():
        gui_hooks.main_window_did_init.append(_patch_after_addons_load)
