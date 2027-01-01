"""Write AnkiConnect's config (the add-on's meta.json) from the environment.

The API key is read from ANKICONNECT_API_KEY, not argv, so it never shows up in `ps`. Nothing
here prints it.
"""

import json
import os
import sys

CORS_ORIGINS = [
    "https://ankiswipe.pages.dev",
    "http://localhost:5173",
    "http://localhost:8788",
]


def main() -> None:
    path = sys.argv[1]
    config = {
        "apiKey": os.environ["ANKICONNECT_API_KEY"],
        "apiLogPath": None,
        "webBindAddress": "0.0.0.0",
        "webBindPort": 8765,
        # AnkiConnect accepts one connection per 25 ms poll, and its default listen queue of 5
        # drops the rest of a burst (e.g. the app's parallel searches): the proxy then answers 502.
        "webBacklog": 128,
        "webCorsOriginList": CORS_ORIGINS,
        "ignoreOriginList": [],
    }
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as file:
        json.dump({"config": config}, file, indent=2)


if __name__ == "__main__":
    main()
