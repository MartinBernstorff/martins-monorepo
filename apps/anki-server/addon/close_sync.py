"""Sync only the collection when Anki closes, not media.

On close (SIGTERM: a deploy, a reboot, `docker stop`), Anki syncs the collection and media
and waits for a running media sync to finish. A media download can take minutes, longer than
Docker waits before it kills the container, and the collection sync, which carries the answers,
would wait behind it. Media is not urgent: the next start's media sync continues where this
one stopped.
"""

from aqt import gui_hooks, mw

from .log import log


def setup() -> None:
    gui_hooks.profile_will_close.append(_skip_media_sync)


def _skip_media_sync() -> None:
    assert mw is not None
    # On this instance only, so the profile's own setting (saved on close) is unchanged.
    mw.pm.media_syncing_enabled = lambda: False  # type: ignore[method-assign]
    if mw.media_syncer.is_syncing() and mw.col is not None:
        # Only the media sync: `media_syncer.abort()` would also flag the collection sync.
        mw.col.abort_media_sync()
        log("closing: media sync stopped; it continues at the next start")
