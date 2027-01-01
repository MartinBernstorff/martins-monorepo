"""Full-download smoke test against a running Anki server that has synced with AnkiWeb.

Forces "full sync required" by adding a field to a note type on the server only (a schema
change). That change is never sent to AnkiWeb: the server's only answer to a full sync is to
download, which discards it. Checks both places that sync:
  1. AnkiConnect `collection.sync` returns `succeeded` (no dialog left waiting), the field is
     gone and the deck count matches the count before.
  2. Anki's own sync on profile close/open (`docker restart`): the field is gone afterwards,
     and the container log shows the full download.

Prints only counts, timings and the add-on's log lines: never the key or note contents.
Settings: ANKI_SERVER_CONTAINER (default anki-swiper-server), ANKI_SERVER_SYNC_TIMEOUT
(seconds, default 600), and the AnkiConnect settings in ankiconnect.py.
"""

import os
import subprocess
import sys
import time
from typing import Any

from ankiconnect import RpcError, rpc

CONTAINER = os.environ.get("ANKI_SERVER_CONTAINER", "anki-swiper-server")
TIMEOUT = int(os.environ.get("ANKI_SERVER_SYNC_TIMEOUT", "600"))
FIELD = "anki-swiper full download check"
LOG_PREFIX = "anki-swiper-server:"


def fail(message: str) -> None:
    sys.exit(f"FAIL {message}")


def wait_for[T](what: str, attempt: Any) -> T:
    deadline = time.monotonic() + TIMEOUT
    last_problem = "no answer yet"
    while time.monotonic() < deadline:
        try:
            if (result := attempt()) is not None:
                return result
        except RpcError as err:
            last_problem = str(err)
        time.sleep(2)
    sys.exit(f"FAIL {what} within {TIMEOUT}s (last: {last_problem})")


def deck_count() -> int:
    return len(rpc("decks.list", {}))


def has_check_field(note_type_id: str) -> bool:
    fields = rpc("noteTypes.get", {"noteType": {"id": note_type_id}})["fields"]
    return any(field["name"] == FIELD for field in fields)


def add_check_field(note_type_id: str) -> None:
    edit = {"op": "addField", "field": {"name": FIELD}}
    rpc("noteTypes.editStructure", {"noteType": {"id": note_type_id}, "edits": [edit]})
    if not has_check_field(note_type_id):
        fail("the check field was not added")


def addon_log_since(since: str) -> list[str]:
    out = subprocess.run(
        ["docker", "logs", "--since", since, CONTAINER],
        capture_output=True,
        text=True,
        check=True,
    )
    lines = (out.stdout + out.stderr).splitlines()
    return [line for line in lines if LOG_PREFIX in line]


def expect_log(lines: list[str], text: str) -> None:
    if not any(text in line for line in lines):
        fail(f"no add-on log line containing {text!r}; add-on log:\n" + "\n".join(lines))
    print(f"ok   log: {text}")


def docker_timestamp() -> str:
    # Unix seconds: `docker logs --since` reads them without timezone ambiguity.
    return str(int(time.time()) - 1)


def check_collection_sync(note_type_id: str, decks: int) -> None:
    since = docker_timestamp()
    add_check_field(note_type_id)
    start = time.monotonic()
    handle = rpc("collection.sync", {"includeMedia": False})

    def finished() -> dict[str, Any] | None:
        operation = rpc("operations.get", {"operationId": handle["operationId"]})
        return operation if operation["state"] in ("succeeded", "failed", "cancelled") else None

    operation = wait_for("collection.sync finishes", finished)
    if operation["state"] != "succeeded":
        error = operation.get("error") or {}
        fail(f"collection.sync {operation['state']}: {error.get('message')}")
    print(f"ok   collection.sync succeeded after {int(time.monotonic() - start)}s")

    if has_check_field(note_type_id):
        fail("the server-only field survived collection.sync; no full download happened")
    print("ok   the server-only field is gone")
    if (after := deck_count()) != decks:
        fail(f"deck count changed from {decks} to {after}")
    print(f"ok   decks.list: {after} decks, as before")
    expect_log(addon_log_since(since), "collection.sync requires a full sync; downloading")


def check_restart(note_type_id: str) -> None:
    since = docker_timestamp()
    add_check_field(note_type_id)
    start = time.monotonic()
    # Anki syncs when the profile closes (SIGTERM) and again when it opens. Either may be the
    # one that needs the full sync; give the close time to finish the download.
    subprocess.run(["docker", "restart", "-t", "300", CONTAINER], check=True, capture_output=True)

    def field_gone() -> bool | None:
        return True if not has_check_field(note_type_id) else None

    wait_for("the server-only field disappears after a restart", field_gone)
    print(f"ok   after restart, the server-only field is gone ({int(time.monotonic() - start)}s)")
    lines = addon_log_since(since)
    expect_log(lines, "full sync required; downloading the collection from AnkiWeb")
    expect_log(lines, "full download from AnkiWeb finished")


def main() -> None:
    decks = wait_for("the server answers with a synced collection", lambda: deck_count() or None)
    if decks <= 1:
        fail("the collection looks empty; run smoke-sync on this server first")
    note_type_id = rpc("noteTypes.list", {})[0]["id"]
    if has_check_field(note_type_id):
        fail(f"the note type already has a field named {FIELD!r}")
    print(f"Server has {decks} decks. Forcing full syncs with a server-only schema change ...")

    check_collection_sync(note_type_id, decks)
    check_restart(note_type_id)
    print("Full-download smoke test passed.")


if __name__ == "__main__":
    main()
