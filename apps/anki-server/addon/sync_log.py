"""Log when collection and media syncs start and finish, so the container log shows them."""

from aqt import gui_hooks

from .log import log


def setup() -> None:
    gui_hooks.sync_will_start.append(lambda: log("collection sync started"))
    gui_hooks.sync_did_finish.append(lambda: log("collection sync finished"))
    gui_hooks.media_sync_did_start_or_stop.append(
        lambda running: log("media sync started" if running else "media sync finished")
    )
