"""Logging for the server add-on, to stdout (the container log).

Never pass credentials, the sync key, or AnkiWeb user data to `log`.
"""

import time


def log(message: str) -> None:
    print(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} anki-swiper-server: {message}", flush=True)
