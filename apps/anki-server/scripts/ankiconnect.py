"""Minimal AnkiConnect v1 client for the smoke scripts. Never prints the key.

Settings come from env vars: ANKI_SERVER_URL (or ANKI_SERVER_PORT), ANKICONNECT_API_KEY (or
ANKI_SERVER_ENV_FILE).
"""

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


class RpcError(Exception):
    def __init__(self, message: str, kind: str | None = None) -> None:
        super().__init__(message)
        # AnkiConnect's error type (e.g. `busy`); None if the request itself failed.
        self.kind = kind


def api_key() -> str:
    if key := os.environ.get("ANKICONNECT_API_KEY"):
        return key
    env_file = Path(os.environ.get("ANKI_SERVER_ENV_FILE", "~/.config/anki-swiper/local.env")).expanduser()
    for line in env_file.read_text().splitlines():
        if line.startswith("ANKICONNECT_API_KEY="):
            return line.removeprefix("ANKICONNECT_API_KEY=")
    sys.exit(f"FAIL no ANKICONNECT_API_KEY in the environment or {env_file}")


URL = (
    os.environ.get("ANKI_SERVER_URL", f"http://localhost:{os.environ.get('ANKI_SERVER_PORT', '8766')}")
    + "/api/v1"
)
KEY = api_key()


def rpc(method: str, params: dict[str, Any]) -> Any:
    body = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params})
    request = urllib.request.Request(
        URL,
        data=body.encode(),
        headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            reply = json.load(response)
    except (urllib.error.URLError, ConnectionError, TimeoutError) as err:
        raise RpcError(f"{type(err).__name__}") from err
    if "error" in reply:
        error = reply["error"]
        # AnkiConnect puts the error kind in `data.type` (plugin/protocol.py, ApiError.record).
        kind = (error.get("data") or {}).get("type") or error.get("message")
        raise RpcError(f"{method}: {kind}", kind)
    return reply["result"]
