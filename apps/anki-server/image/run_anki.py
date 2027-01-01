"""Start Anki (same as the `anki` command), holding the AnkiWeb login in memory only.

boot.sh passes ANKIWEB_USER and ANKIWEB_PASS on stdin (one per line) and removes them from
the environment, so neither this process's environment nor any process Anki starts (Qt
WebEngine, media players) carries them. The server add-on takes them once via
`take_ankiweb_credentials`.
"""

import os
import sys

_credentials: tuple[str, str] | None = None


def take_ankiweb_credentials() -> tuple[str, str] | None:
    """Return the AnkiWeb user and password once (None if unset), then forget them."""
    global _credentials
    credentials, _credentials = _credentials, None
    return credentials


def _read_credentials_from_stdin() -> None:
    global _credentials
    lines = sys.stdin.read().split("\n")
    # Nothing else in Anki reads stdin.
    devnull = os.open(os.devnull, os.O_RDONLY)
    os.dup2(devnull, 0)
    os.close(devnull)
    user = lines[0] if lines else ""
    password = lines[1] if len(lines) > 1 else ""
    if user and password:
        _credentials = (user, password)


if __name__ == "__main__":
    _read_credentials_from_stdin()
    from aqt import run

    run()
