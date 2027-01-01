"""Sync smoke test against a running Anki server that is logged in to AnkiWeb.

Start the server on an empty data dir, then run this right away. It checks that the server
downloads the AnkiWeb collection and its media by itself:
  - `decks.list` returns more than the empty collection's single default deck
  - media arrives: `media.list` is non-empty and its count stops changing
  - `media.get` returns a file that a real note references (or, if no referenced file exists
    on AnkiWeb, any downloaded file, with a warning)

Prints only counts, sizes and timings: never the key, deck names, or note contents.
Settings come from env vars: ANKI_SERVER_URL (or ANKI_SERVER_PORT), ANKICONNECT_API_KEY (or
ANKI_SERVER_ENV_FILE), ANKI_SERVER_SYNC_TIMEOUT (seconds, default 1800).
"""

import base64
import html
import os
import re
import sys
import time
from collections.abc import Callable

from ankiconnect import RpcError, rpc

POLL_SECONDS = 5
# The media folder counts as fully synced once its file count is unchanged this long.
MEDIA_SETTLED_SECONDS = 30
# Anki stores media references in field HTML: <img src="...">, and [sound:...] for audio.
MEDIA_REFERENCE = re.compile(r"""<img[^>]*?\ssrc=["']?([^"'>\s]+)|\[sound:([^\]]+)\]""")
TIMEOUT = int(os.environ.get("ANKI_SERVER_SYNC_TIMEOUT", "1800"))
START = time.monotonic()


def elapsed() -> int:
    return int(time.monotonic() - START)


def poll[T](what: str, attempt: Callable[[], T | None]) -> T:
    last_problem = "no answer yet"
    while elapsed() < TIMEOUT:
        try:
            if (result := attempt()) is not None:
                return result
        except RpcError as err:
            last_problem = str(err)
        time.sleep(POLL_SECONDS)
    sys.exit(f"FAIL {what} within {TIMEOUT}s (last: {last_problem})")


def real_decks() -> int | None:
    count = len(rpc("decks.list", {}))
    # An empty collection has only the default deck.
    return count if count > 1 else None


def referenced_media() -> list[str] | None:
    found: list[str] = []
    # `\:` keeps Anki from reading "sound:" as a field search.
    for query in ('"<img"', '"[sound\\:"'):
        ids = rpc("notes.search", {"query": query, "limit": 1000})["ids"]
        if not ids:
            continue
        for item in rpc("notes.getMany", {"ids": ids})["items"]:
            for value in item.get("result", {}).get("fields", {}).values():
                for match in MEDIA_REFERENCE.finditer(value):
                    name = html.unescape(match.group(1) or match.group(2))
                    if "/" not in name and name not in found:
                        found.append(name)
    return found or None


def media_size(name: str) -> int:
    return len(base64.b64decode(rpc("media.get", {"filename": name})["data"]))


def settled_media_list() -> list[str]:
    """Wait until the media folder has files and its count stops changing (media sync done)."""
    previous: int | None = None
    stable_since = time.monotonic()

    def attempt() -> list[str] | None:
        nonlocal previous, stable_since
        names = rpc("media.list", {})
        if len(names) != previous:
            previous, stable_since = len(names), time.monotonic()
            return None
        settled = time.monotonic() - stable_since >= MEDIA_SETTLED_SECONDS
        return names if names and settled else None

    return poll("media files arrive and stop changing", attempt)


def main() -> None:
    print(f"Waiting up to {TIMEOUT}s for the server to download from AnkiWeb ...")
    decks = poll("real decks appear", real_decks)
    print(f"ok   decks.list: {decks} decks after {elapsed()}s")

    media = settled_media_list()
    settled_at = elapsed() - MEDIA_SETTLED_SECONDS
    print(f"ok   media.list: {len(media)} files, count settled after ~{settled_at}s")

    on_disk = set(media)
    referenced = referenced_media() or []
    present = [name for name in referenced if name in on_disk]
    if present:
        print(f"ok   media.get: a note-referenced file, {media_size(present[0])} bytes")
    else:
        # Notes can reference files that never reached AnkiWeb ("missing media").
        print(
            f"warn none of the {len(referenced)} files that notes reference (<img>, [sound:])"
            " are in the media folder; checking a file from media.list instead"
        )
        print(f"ok   media.get: a downloaded file, {media_size(media[0])} bytes")
    print("Sync smoke test passed.")


if __name__ == "__main__":
    main()
