"""Create prefs21.db with one profile, unless it exists.

Without it, Anki's first run blocks on a modal language picker. The format mirrors
aqt/profiles.py: a `profiles` table of pickled dicts, with global settings under `_global`.
"""

import os
import pickle
import random
import sqlite3
import sys
import time


def main() -> None:
    data_dir, profile = sys.argv[1], sys.argv[2]
    path = os.path.join(data_dir, "prefs21.db")
    if os.path.exists(path):
        return

    now = int(time.time())
    meta = {
        "ver": 0,
        "updates": False,
        "created": now,
        "id": random.randrange(0, 2**63),
        "lastMsg": 0,
        "suppressUpdate": True,
        "firstRun": False,
        "defaultLang": "en_US",
        "check_for_updates": False,
        "check_for_addon_updates": False,
        "last_loaded_profile_name": profile,
    }
    # aqt.profiles.profileConf, as Anki creates it for a new profile.
    profile_conf = {
        "mainWindowGeom": None,
        "mainWindowState": None,
        "numBackups": 50,
        "lastOptimize": now,
        "searchHistory": [],
        "syncKey": None,
        "syncMedia": True,
        "autoSync": True,
        "allowHTML": False,
        "importMode": 1,
        "lastColour": "#00f",
        "stripHTML": True,
        "deleteMedia": False,
    }

    db = sqlite3.connect(path)
    with db:
        db.execute("create table profiles (name text primary key collate nocase, data blob not null)")
        db.execute("insert into profiles values ('_global', ?)", (pickle.dumps(meta, protocol=4),))
        db.execute("insert into profiles values (?, ?)", (profile, pickle.dumps(profile_conf, protocol=4)))
    db.close()
    print(f"boot: seeded {path} with profile {profile!r}")


if __name__ == "__main__":
    main()
