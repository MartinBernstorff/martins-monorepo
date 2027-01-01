#!/bin/sh
# Runs as `anki`: prepares the data dir, then replaces itself with Anki under supervise.py.
# Never add `set -x` or echo env vars: the environment carries secrets.
set -eu

data_dir="${ANKI_DATA_DIR:-/data}"
addons_dir="$data_dir/addons21"
profile="User 1"

# 32 random bytes are at least 43 characters in any common encoding (base64: 43, hex: 64).
key_length=$(printf %s "${ANKICONNECT_API_KEY:-}" | wc -c)
if [ "$key_length" -lt 43 ]; then
  echo "boot: ANKICONNECT_API_KEY must be set to at least 32 random bytes (e.g. openssl rand -hex 32)." >&2
  exit 1
fi

# First boot: a prefs21.db with one profile, so Anki opens it without the language picker or
# the profile manager.
python3 /opt/anki/bin/seed_prefs.py "$data_dir" "$profile"
# No GPU: render in software instead of failing over from OpenGL at every start.
[ -f "$data_dir/gldriver6" ] || echo software >"$data_dir/gldriver6"

# Replace every add-on that ships with the image (AnkiConnect, and the server add-on once it
# exists), so the data dir never runs stale add-on code.
mkdir -p "$addons_dir"
for addon in /opt/anki/addons21/*/; do
  name=$(basename "$addon")
  rm -rf "${addons_dir:?}/$name"
  cp -r "$addon" "$addons_dir/$name"
done

python3 /opt/anki/bin/write_ankiconnect_config.py "$addons_dir/AnkiConnect/meta.json"

echo "boot: starting Anki on profile \"$profile\" in $data_dir"
# The AnkiWeb login goes to Anki on stdin (a here-document, so not in argv) and is removed
# from the environment, so neither Anki's nor its child processes' environment carries it.
# supervise.py runs Anki, kills it if it hangs and then exits non-zero, so that the container
# is restarted (Docker's restart policy).
exec env -u ANKIWEB_USER -u ANKIWEB_PASS \
  python3 /opt/anki/bin/supervise.py \
  python3 /opt/anki/bin/run_anki.py -b "$data_dir" -p "$profile" <<EOF
${ANKIWEB_USER:-}
${ANKIWEB_PASS:-}
EOF
