"""Run Anki and kill it if it hangs, so that the container exits and is started again.

Usage: supervise.py <command...>. Runs the command (Anki) as a child, with this process's
stdin, and watches AnkiConnect's unauthenticated `GET /` on localhost. AnkiConnect answers it
from a timer on Anki's main thread, so no answer means Anki's event loop is stuck. After
ANKI_SERVER_WATCHDOG_FAILURES consecutive failed checks (default 4, one every
ANKI_SERVER_WATCHDOG_INTERVAL_SECONDS, default 30), it kills Anki and its child processes.

Exit status: Anki's when Anki exited after SIGTERM/SIGINT (a stop); 1 otherwise (a hang,
or Anki exiting by itself), so that Docker's restart policy starts the container again.

SIGTERM and SIGINT are passed to Anki, which closes the profile and syncs; the watchdog stops
checking from then on, so a long close-time sync is never killed.
"""

import os
import signal
import subprocess
import sys
import threading
import time
import urllib.request

URL = "http://127.0.0.1:8765/"
INTERVAL = float(os.environ.get("ANKI_SERVER_WATCHDOG_INTERVAL_SECONDS", "30"))
FAILURES = int(os.environ.get("ANKI_SERVER_WATCHDOG_FAILURES", "4"))
# Until AnkiConnect first answers, Anki may still be starting (first boot: a full download).
STARTUP_SECONDS = float(os.environ.get("ANKI_SERVER_WATCHDOG_STARTUP_SECONDS", "900"))
TIMEOUT = 10

_stopping = threading.Event()
_killed = threading.Event()


def log(message: str) -> None:
    print(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} watchdog: {message}", flush=True)


def anki_answers() -> bool:
    try:
        with urllib.request.urlopen(URL, timeout=TIMEOUT) as response:
            return response.status == 200
    except (OSError, ValueError):
        return False


def kill(anki: subprocess.Popen[bytes], reason: str) -> None:
    if _stopping.is_set():
        return
    log(f"{reason}; killing Anki")
    _killed.set()
    # Anki leads its own process group (Qt WebEngine, media players): kill all of it.
    os.killpg(anki.pid, signal.SIGKILL)


def watch(anki: subprocess.Popen[bytes]) -> None:
    started = time.monotonic()
    while not anki_answers():
        if _stopping.wait(5) or anki.poll() is not None:
            return
        if time.monotonic() - started > STARTUP_SECONDS:
            kill(anki, f"AnkiConnect did not answer within {STARTUP_SECONDS:g} s of starting")
            return
    log(f"AnkiConnect answers; checking every {INTERVAL:g} s")
    failures = 0
    while not _stopping.wait(INTERVAL) and anki.poll() is None:
        if anki_answers():
            failures = 0
            continue
        failures += 1
        log(f"AnkiConnect did not answer ({failures} of {FAILURES})")
        if failures >= FAILURES:
            kill(anki, f"no answer {FAILURES} times in a row")
            return


def main() -> None:
    anki = subprocess.Popen(sys.argv[1:], start_new_session=True)
    # Anki has read, or will read, the AnkiWeb login from the shared stdin; this process never does.
    devnull = os.open(os.devnull, os.O_RDONLY)
    os.dup2(devnull, 0)
    os.close(devnull)
    log(f"Anki started (pid {anki.pid})")

    def stop(signum: int, _frame: object) -> None:
        _stopping.set()
        anki.send_signal(signum)

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    threading.Thread(target=watch, args=(anki,), daemon=True).start()

    status = anki.wait()
    if _stopping.is_set() and not _killed.is_set():
        # A negative status is a signal number, as 128 + n in a shell.
        sys.exit(status if status >= 0 else 128 - status)
    if not _killed.is_set():
        log(f"Anki exited by itself (status {status})")
    sys.exit(1)


if __name__ == "__main__":
    main()
