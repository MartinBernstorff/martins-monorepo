"""Log in to AnkiWeb from ANKIWEB_USER / ANKIWEB_PASS when the profile has no sync key.

Runs on `profile_did_open`, which Anki fires right before its sync-on-open. With the key
stored, that sync runs as on any desktop: a normal sync, plus media.

The credentials are never in Anki's environment: boot.sh hands them to the launcher
(image/run_anki.py, the `__main__` module) on stdin, and this module takes them from there
once at add-on load. Nothing here prints the credentials or the sync key.
"""

import sys

from aqt import gui_hooks, mw

from .log import log

_credentials: tuple[str, str] | None = None


def setup() -> None:
    global _credentials
    take = getattr(sys.modules["__main__"], "take_ankiweb_credentials", None)
    _credentials = take() if callable(take) else None
    gui_hooks.profile_did_open.append(_on_profile_did_open)


def _on_profile_did_open() -> None:
    global _credentials
    assert mw is not None
    if mw.pm.sync_auth():
        _credentials = None
        return
    if _credentials is None:
        log("no AnkiWeb sync key and ANKIWEB_USER / ANKIWEB_PASS not set; not syncing")
        return

    user, password = _credentials
    # Blocking on purpose: the sync-on-open that follows this hook only runs if the key is
    # already stored.
    try:
        auth = mw.col.sync_login(username=user, password=password, endpoint=mw.pm.sync_endpoint())
    except Exception as err:
        # AnkiWeb's error messages do not echo the credentials.
        log(f"AnkiWeb login failed: {type(err).__name__}: {err}")
        return
    finally:
        _credentials = None

    mw.pm.set_sync_key(auth.hkey)
    mw.pm.set_sync_username(user)
    # Persist now rather than on profile close, which a killed container never reaches.
    mw.pm.save()
    log("logged in to AnkiWeb; sync key stored in the profile")
