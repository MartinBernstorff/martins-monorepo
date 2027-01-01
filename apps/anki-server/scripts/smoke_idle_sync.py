"""Idle-sync smoke test against a running local Anki server, without answering real cards.

Start the server with the idle-sync test hooks on and a short delay, e.g.
  ANKI_SERVER_IDLE_SYNC_TEST=1 ANKI_SERVER_IDLE_SYNC_DELAY_SECONDS=3 \\
  ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS=10 sh scripts/run-local.sh
then run this. It stands in for answered cards by creating the test trigger file in the data
dir, and reads the container log (`docker logs`) to check that:
  - one trigger leads to one idle sync, which finishes without error
  - triggers in quick succession are debounced into one idle sync
  - while an idle sync is in flight, `collection.sync` (the app sync) gets `busy`, and a
    trigger that comes due is rescheduled rather than starting a second sync
Prints only log lines from the add-on and error kinds: never the key.
Settings come from env vars: ANKI_SERVER_CONTAINER, ANKI_SERVER_DATA_DIR, the three settings
above (the same values the container was started with), and the AnkiConnect settings in
ankiconnect.py.
"""

import os
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from ankiconnect import RpcError, rpc

CONTAINER = os.environ.get("ANKI_SERVER_CONTAINER", "anki-swiper-server")
DATA_DIR = Path(os.environ.get("ANKI_SERVER_DATA_DIR", "~/anki-swiper-data")).expanduser()
TRIGGER = DATA_DIR / "idle_sync_test_trigger"
DELAY = float(os.environ.get("ANKI_SERVER_IDLE_SYNC_DELAY_SECONDS", "3"))
HOLD = float(os.environ.get("ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS", "10"))
# Generous: the image runs emulated on Apple Silicon, and the boot sync may be a full download.
BOOT_TIMEOUT = int(os.environ.get("ANKI_SERVER_SYNC_TIMEOUT", "1800"))
STEP_TIMEOUT = DELAY + HOLD + 120


def rpc_error_kind(method: str, params: dict[str, Any]) -> str | None:
    """Call AnkiConnect; return the error kind, or None on success."""
    try:
        rpc(method, params)
    except RpcError as err:
        return err.kind or str(err)
    return None


def addon_log() -> list[str]:
    out = subprocess.run(["docker", "logs", CONTAINER], capture_output=True, text=True, check=True)
    return [line for line in (out.stdout + out.stderr).splitlines() if "anki-swiper-server:" in line]


def wait_for[T](what: str, timeout: float, attempt: Callable[[], T | None]) -> T:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if (result := attempt()) is not None:
            return result
        time.sleep(0.5)
    sys.exit(f"FAIL {what} within {timeout:g}s")


def new_lines(since: int) -> list[str]:
    return addon_log()[since:]


def count(lines: list[str], text: str) -> int:
    return sum(1 for line in lines if line.endswith(text) or f": {text}" in line)


def trigger() -> None:
    TRIGGER.touch()


def wait_until_idle(timeout: float) -> int:
    """Wait until no collection sync runs and no trigger is pending; return the log length."""

    def attempt() -> int | None:
        lines = addon_log()
        booted = count(lines, "idle sync: test hooks enabled") > 0
        anki_idle = count(lines, "collection sync started") == count(lines, "collection sync finished")
        idle_idle = count(lines, "idle sync started") == sum(
            1 for line in lines if "idle sync finished" in line or "idle sync failed" in line
        )
        return len(lines) if booted and anki_idle and idle_idle and not TRIGGER.exists() else None

    return wait_for("the server to be up with test hooks and no sync running", timeout, attempt)


def assert_no_failures(lines: list[str]) -> None:
    failed = [line for line in lines if "idle sync failed" in line]
    if failed:
        sys.exit("FAIL " + failed[0])


def wait_for_line(since: int, text: str, n: int = 1) -> list[str]:
    def attempt() -> list[str] | None:
        lines = new_lines(since)
        assert_no_failures(lines)
        return lines if sum(1 for line in lines if text in line) >= n else None

    return wait_for(f"{n}x '{text}' in the log", STEP_TIMEOUT, attempt)


def one_trigger_one_sync() -> None:
    start = wait_until_idle(BOOT_TIMEOUT)
    trigger()
    lines = wait_for_line(start, "idle sync finished")
    if count(lines, "idle sync started") != 1:
        sys.exit(f"FAIL expected 1 idle sync, log: {lines}")
    print("ok   one trigger -> one idle sync, finished without error")


def debounced() -> None:
    start = wait_until_idle(STEP_TIMEOUT)
    # Three "answers", each well within the delay of the previous one.
    for _ in range(3):
        trigger()
        wait_for("the trigger to be picked up", 10, lambda: None if TRIGGER.exists() else True)
        time.sleep(DELAY / 3)
    wait_for_line(start, "idle sync finished")
    time.sleep(DELAY + 2)
    lines = new_lines(start)
    if (started := count(lines, "idle sync started")) != 1:
        sys.exit(f"FAIL 3 quick triggers started {started} idle syncs, expected 1")
    print("ok   3 triggers within the delay -> 1 idle sync")


def no_second_sync_while_in_flight() -> None:
    if HOLD < DELAY + 3:
        sys.exit("FAIL needs ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS >= delay + 3")
    start = wait_until_idle(STEP_TIMEOUT)
    trigger()
    wait_for_line(start, "idle sync started")
    kind = rpc_error_kind("collection.sync", {"includeMedia": False})
    if kind != "busy":
        sys.exit(f"FAIL collection.sync during an idle sync: expected busy, got {kind}")
    print("ok   collection.sync during an idle sync -> busy")

    trigger()
    lines = wait_for_line(start, "rescheduled")
    if count(lines, "idle sync started") != 1 or count(lines, "idle sync finished") != 0:
        sys.exit(f"FAIL expected the first idle sync alone in flight, log: {lines}")
    print("ok   trigger due during an idle sync -> rescheduled, no second sync")

    lines = wait_for_line(start, "idle sync finished", n=2)
    started_finished = [
        line.split("anki-swiper-server: ")[1]
        for line in lines
        if "idle sync started" in line or "idle sync finished" in line
    ]
    expected = ["idle sync started", "idle sync finished"] * 2
    if started_finished != expected:
        sys.exit(f"FAIL idle syncs overlapped: {started_finished}")
    print("ok   the rescheduled idle sync ran after the first finished")


def main() -> None:
    print(f"Waiting for {CONTAINER} to finish booting and syncing ...")
    one_trigger_one_sync()
    debounced()
    no_second_sync_while_in_flight()
    print("Idle-sync smoke test passed.")


if __name__ == "__main__":
    main()
