"""Sync the collection with AnkiWeb once answering pauses.

Every answered card (from AnkiConnect's `scheduling.answer`, or any other caller of the v3
scheduler's `answer_card`) restarts a timer; when it runs out (ANKI_SERVER_IDLE_SYNC_DELAY_SECONDS,
default 30), the server runs a normal collection sync. Media is left to Anki's own media sync.

If a sync is already in flight when the timer runs out (Anki's own, the app's
`collection.sync`, or a previous idle sync), the idle sync is rescheduled by the same delay
rather than run alongside it. While an idle sync runs it counts as a background operation, so
AnkiConnect answers `collection.sync` with `busy` and the app retries.

A failed idle sync is retried after 30 s, 2 min and 5 min, then left to the next answer.

A full sync, if AnkiWeb requires one, goes through Anki's own `aqt.sync.full_sync`, so the
server's full-sync handling applies to it too.

Test hooks, off unless ANKI_SERVER_IDLE_SYNC_TEST=1 (never set it in production):
  - creating the file `idle_sync_test_trigger` in the data dir counts as one answered card,
    so the trigger can be tested without answering real cards;
  - ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS keeps each idle sync in flight that much longer,
    so a test can act while one is running.
"""

import os
import time
from pathlib import Path
from typing import Any

import aqt.sync
from anki.collection import Collection
from anki.scheduler.v3 import Scheduler
from aqt import gui_hooks, mw
from aqt.operations import QueryOp
from aqt.qt import QTimer, qconnect

from .error_reporting import report_message
from .log import log

_TEST_TRIGGER_FILE = "idle_sync_test_trigger"
_TEST_POLL_MS = 500
# Delays before retrying a failed idle sync; after the last, the next answer starts one.
_RETRY_DELAYS_SECONDS = (30, 120, 300)

_timer: QTimer | None = None
_test_poll_timer: QTimer | None = None
# True from the start of an idle sync until it and any full sync it leads to have finished.
_idle_sync_running = False
# Anki's own syncs (on profile open, the sync button) announce themselves with these hooks.
_anki_sync_running = False
# Idle syncs that failed since the last one that succeeded.
_failures = 0


def setup() -> None:
    _watch_answers()
    gui_hooks.profile_did_open.append(_on_profile_did_open)
    gui_hooks.profile_will_close.append(_on_profile_will_close)
    gui_hooks.sync_will_start.append(_on_anki_sync_will_start)
    gui_hooks.sync_did_finish.append(_on_anki_sync_did_finish)


def _delay_ms() -> int:
    return int(float(os.environ.get("ANKI_SERVER_IDLE_SYNC_DELAY_SECONDS", "30")) * 1000)


def _test_hooks_enabled() -> bool:
    return os.environ.get("ANKI_SERVER_IDLE_SYNC_TEST") == "1"


def _watch_answers() -> None:
    """Wrap the scheduler's answer_card, which AnkiConnect's answer methods call directly
    (they fire no GUI hook)."""
    answer_card = Scheduler.answer_card

    def answer_card_then_schedule_sync(self: Scheduler, *args: Any, **kwargs: Any) -> Any:
        result = answer_card(self, *args, **kwargs)
        _on_card_answered()
        return result

    Scheduler.answer_card = answer_card_then_schedule_sync  # type: ignore[method-assign]


def _on_card_answered() -> None:
    # AnkiConnect may answer off the main thread; Qt timers belong to the main thread.
    assert mw is not None
    mw.taskman.run_on_main(_restart_timer)


def _restart_timer() -> None:
    if _timer is not None:
        _timer.start(_delay_ms())


def _on_profile_did_open() -> None:
    global _timer, _test_poll_timer
    assert mw is not None
    _timer = QTimer(mw)
    _timer.setSingleShot(True)
    qconnect(_timer.timeout, _on_timer)
    log(f"idle sync: {_delay_ms() / 1000:g} s after the last answer")
    if _test_hooks_enabled():
        _test_poll_timer = QTimer(mw)
        qconnect(_test_poll_timer.timeout, _poll_test_trigger)
        _test_poll_timer.start(_TEST_POLL_MS)
        log("idle sync: test hooks enabled")


def _on_profile_will_close() -> None:
    global _timer, _test_poll_timer
    for timer in (_timer, _test_poll_timer):
        if timer is not None:
            timer.stop()
    _timer = _test_poll_timer = None


def _on_anki_sync_will_start() -> None:
    global _anki_sync_running
    _anki_sync_running = True


def _on_anki_sync_did_finish() -> None:
    global _anki_sync_running
    _anki_sync_running = False


# Idle syncs that failed since the last one that succeeded.
_failures = 0


def _sync_in_flight() -> bool:
    assert mw is not None
    return (
        _idle_sync_running
        or _anki_sync_running
        # AnkiConnect's collection.sync runs under a progress window.
        or bool(mw.progress.busy())
        or mw._background_op_count > 0
    )


def _on_timer() -> None:
    assert mw is not None
    if mw.col is None:
        return
    if _sync_in_flight():
        log("idle sync: another sync or collection operation is in flight; rescheduled")
        _restart_timer()
        return
    auth = mw.pm.sync_auth()
    if auth is None:
        log("idle sync: no AnkiWeb sync key; skipped")
        return
    _start_sync(auth)


def _start_sync(auth: Any) -> None:
    global _idle_sync_running
    assert mw is not None
    _idle_sync_running = True
    log("idle sync started")
    hold_seconds = (
        float(os.environ.get("ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS", "0")) if _test_hooks_enabled() else 0
    )

    def sync(col: Collection) -> Any:
        if hold_seconds:
            time.sleep(hold_seconds)
        return col.sync_collection(auth, sync_media=False)

    QueryOp(parent=mw, op=sync, success=_on_synced).failure(_on_failed).run_in_background()


def _on_synced(out: Any) -> None:
    global _failures
    assert mw is not None
    _failures = 0
    # Same bookkeeping as aqt.sync.sync_collection.
    mw.col._load_scheduler()
    mw.pm.set_host_number(out.host_number)
    if out.new_endpoint:
        mw.pm.set_current_sync_url(out.new_endpoint)
    if out.required in (out.NO_CHANGES, out.NORMAL_SYNC):
        _finish("idle sync finished")
        return
    log("idle sync: AnkiWeb requires a full sync")
    # Looked up at call time, so the server's full-sync handling applies.
    aqt.sync.full_sync(mw, out, lambda: _finish("idle sync finished (full sync)"))


def _on_failed(err: Exception) -> None:
    global _failures
    # AnkiWeb's error messages carry neither the sync key nor the credentials.
    _finish(f"idle sync failed: {type(err).__name__}: {err}")
    if _failures >= len(_RETRY_DELAYS_SECONDS):
        _failures = 0
        log("idle sync: giving up until the next answer")
        report_message(
            f"idle sync failed after {len(_RETRY_DELAYS_SECONDS)} retries: {type(err).__name__}: {err}"
        )
        return
    delay = _RETRY_DELAYS_SECONDS[_failures]
    _failures += 1
    log(f"idle sync: retry {_failures} of {len(_RETRY_DELAYS_SECONDS)} in {delay} s")
    # The same timer as answers: an answer meanwhile brings the retry forward to the usual delay.
    if _timer is not None:
        _timer.start(delay * 1000)


def _finish(message: str) -> None:
    global _idle_sync_running
    assert mw is not None
    _idle_sync_running = False
    log(message)
    if mw.col is not None:
        mw.col.models._clear_cache()
        mw.reset()


def _poll_test_trigger() -> None:
    assert mw is not None
    trigger = Path(mw.pm.base) / _TEST_TRIGGER_FILE
    if not trigger.exists():
        return
    trigger.unlink(missing_ok=True)
    log("idle sync: test trigger (counts as one answered card)")
    _on_card_answered()
