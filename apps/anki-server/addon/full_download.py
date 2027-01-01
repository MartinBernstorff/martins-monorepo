"""Resolve every required full sync by downloading from AnkiWeb, without asking.

AnkiWeb is the authoritative collection: the server is one more client, and the user edits
on the Mac. When a sync needs a full sync (an empty local collection, or a schema change on
either side), desktop Anki and AnkiConnect both ask which side wins. Headless, nobody answers,
so the sync, and any `collection.sync` request waiting on it, would hang. This answers
"Download" in both places. It never uploads: if AnkiWeb asks for an upload (its collection is
empty), the sync is cancelled instead.

Two places ask:
- Anki's own sync (profile open/close, the sync button, the idle sync) calls
  `aqt.sync.full_sync`, which this replaces. The download itself is aqt's, except that a
  failure is logged instead of shown in a warning dialog.
- AnkiConnect's `collection.sync` asks with `aqt.utils.ask_user_dialog`, which it imports when
  it needs it. This wraps that function and answers AnkiConnect's question only; every other
  dialog is shown as before.
"""

import inspect
from collections.abc import Callable
from concurrent.futures import Future
from typing import Any

import aqt.main
import aqt.sync
import aqt.utils
from anki.errors import Interrupted, SyncError, SyncErrorKind
from anki.sync import SyncOutput
from aqt import gui_hooks

from .log import log

# The question AnkiConnect's `collection.sync` asks (plugin/gui.py, at the pinned commit).
ANKICONNECT_FULL_SYNC_QUESTION = "Anki requires a full sync. Choose the authoritative collection."
DOWNLOAD = "Download"


def setup() -> None:
    aqt.sync.full_sync = _full_download
    aqt.utils.ask_user_dialog = _answering_ankiconnect_with_download(aqt.utils.ask_user_dialog)


def _full_download(mw: aqt.main.AnkiQt, out: SyncOutput, on_done: Callable[[], None]) -> None:
    if out.required == out.FULL_UPLOAD:
        log("AnkiWeb asks for a full upload; the server never uploads, so the sync stops here")
        on_done()
        return

    server_usn = out.server_media_usn if mw.pm.media_syncing_enabled() else None
    reason = "local collection is empty" if out.required == out.FULL_DOWNLOAD else "full sync required"
    log(f"{reason}; downloading the collection from AnkiWeb")

    mw.closeAllWindows(lambda: _download(mw, server_usn, on_done))


def _download(mw: aqt.main.AnkiQt, server_usn: int | None, on_done: Callable[[], None]) -> None:
    """`aqt.sync.full_download`, but a failure goes to the log. aqt's version shows it in a
    warning dialog (`handle_sync_error`), which nobody can dismiss on the server."""
    # Called early, on the main thread, as in aqt.
    gui_hooks.collection_will_temporarily_close(mw.col)

    def download() -> None:
        mw.create_backup_now()
        mw.col.close_for_full_sync()
        mw.col.full_upload_or_download(auth=mw.pm.sync_auth(), server_usn=server_usn, upload=False)

    def on_future_done(future: Future[None]) -> None:
        # As aqt does: reopen whether or not the download succeeded.
        mw.reopen(after_full_sync=True)
        mw.reset()
        try:
            future.result()
        except Interrupted:
            log("full download from AnkiWeb interrupted")
        except Exception as err:
            if isinstance(err, SyncError) and err.kind is SyncErrorKind.AUTH:
                # As aqt does: a rejected sync key is dropped.
                mw.pm.clear_sync_auth()
            # AnkiWeb's error messages carry neither the sync key nor the credentials.
            log(f"full download from AnkiWeb failed: {type(err).__name__}: {err}")
        else:
            log("full download from AnkiWeb finished")
        mw.media_syncer.start_monitoring()
        on_done()

    mw.taskman.with_progress(download, on_future_done)


def _answering_ankiconnect_with_download(
    ask_user_dialog: Callable[..., Any],
) -> Callable[..., Any]:
    signature = inspect.signature(ask_user_dialog)

    def ask(*args: Any, **kwargs: Any) -> Any:
        # Bound like the real call, so the answer does not depend on which arguments
        # AnkiConnect passes by position and which by name.
        try:
            arguments = signature.bind(*args, **kwargs).arguments
        except TypeError:
            return ask_user_dialog(*args, **kwargs)
        if arguments.get("text") != ANKICONNECT_FULL_SYNC_QUESTION:
            return ask_user_dialog(*args, **kwargs)
        callback: Callable[[int], None] = arguments["callback"]
        labels = [_label(button) for button in arguments.get("buttons") or []]
        if DOWNLOAD in labels:
            log("collection.sync requires a full sync; downloading the collection from AnkiWeb")
            callback(labels.index(DOWNLOAD))
        elif labels:
            # AnkiConnect's last button is Cancel; its request fails with `cancelled`.
            log("collection.sync asks for a full upload; the server never uploads, so it is cancelled")
            callback(len(labels) - 1)
        else:
            # Without its buttons the answer's meaning is unknown: no answer is safe, so leave
            # the question to Anki's dialog (the request then waits).
            log("collection.sync asks about a full sync without buttons; not answered")
            return ask_user_dialog(*args, **kwargs)
        return None

    return ask


def _label(button: object) -> object:
    """The text of a button given as a label or a (label, role) pair; other buttons as is."""
    return button[0] if isinstance(button, tuple) else button
