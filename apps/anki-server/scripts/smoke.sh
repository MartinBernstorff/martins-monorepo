#!/bin/sh
# Smoke test against a running Anki server (default: the local container from run-local).
#   - `api.describe` (API v1's version call) succeeds with the API key
#   - the seeded profile is open, so no first-run dialog is blocking Anki
#   - a request without the key gets 401
#   - an allowed origin gets its Access-Control-Allow-Origin header back; others get 403
#   - requestPermission (v1 and legacy) denies an unlisted origin at once instead of waiting
#     on a dialog nobody can click, and grants the app's origin
# Never prints the key.
set -eu

url="${ANKI_SERVER_URL:-http://localhost:${ANKI_SERVER_PORT:-8766}}/api/v1"
env_file="${ANKI_SERVER_ENV_FILE:-$HOME/.config/anki-swiper/local.env}"
origin="https://ankiswipe.pages.dev"
timeout="${ANKI_SERVER_SMOKE_TIMEOUT:-180}"

if [ -z "${ANKICONNECT_API_KEY:-}" ]; then
  ANKICONNECT_API_KEY=$(sed -n 's/^ANKICONNECT_API_KEY=//p' "$env_file")
fi
auth_config=$(mktemp)
trap 'rm -f "$auth_config"' EXIT
# Pass the header through a curl config file, so the key is not in argv.
printf 'header = "Authorization: Bearer %s"\n' "$ANKICONNECT_API_KEY" >"$auth_config"

rpc() {
  printf '{"jsonrpc":"2.0","id":1,"method":"%s","params":{}}' "$1"
}

failures=0
check() {
  if [ "$2" = "$3" ]; then
    echo "ok   $1: $2"
  else
    echo "FAIL $1: expected $3, got $2"
    failures=$((failures + 1))
  fi
}

echo "Waiting up to ${timeout}s for $url ..."
start=$(date +%s)
until curl -s -o /dev/null -X POST --data "$(rpc api.describe)" "$url"; do
  if [ $(($(date +%s) - start)) -ge "$timeout" ]; then
    echo "FAIL server did not answer within ${timeout}s"
    exit 1
  fi
  sleep 2
done
echo "Answering after $(($(date +%s) - start))s"

describe=$(curl -s -K "$auth_config" -X POST --data "$(rpc api.describe)" "$url" |
  python3 -c 'import json, sys; r = json.load(sys.stdin).get("result") or {}; print("apiMajor=%s ankiVersion=%s" % (r.get("apiMajor"), r.get("ankiVersion")))')
check "api.describe with key" "${describe%% *}" "apiMajor=1"
echo "     $describe"

profile=$(curl -s -K "$auth_config" -X POST --data "$(rpc profiles.getActive)" "$url" |
  python3 -c 'import json, sys; print((json.load(sys.stdin).get("result") or {}).get("name"))')
check "active profile" "$profile" "User 1"

status=$(curl -s -o /dev/null -w '%{http_code}' -X POST --data "$(rpc api.describe)" "$url")
check "request without key" "$status" "401"

cors=$(curl -s -D - -o /dev/null -K "$auth_config" -H "Origin: $origin" -X POST \
  --data "$(rpc api.describe)" "$url" |
  tr -d '\r' | sed -n 's/^[Aa]ccess-[Cc]ontrol-[Aa]llow-[Oo]rigin: //p')
check "Access-Control-Allow-Origin for $origin" "$cors" "$origin"

status=$(curl -s -o /dev/null -w '%{http_code}' -K "$auth_config" -H "Origin: https://evil.example" \
  -X POST --data "$(rpc api.describe)" "$url")
check "request from an unlisted origin" "$status" "403"

# requestPermission needs no key. Unpatched AnkiConnect would hold an unlisted origin's request
# open behind a hidden dialog, so a short timeout catches a regression.
permission() {
  curl -s -m 5 -H "Origin: $2" -X POST --data "$3" "$1" |
    python3 -c 'import json, sys; r = json.load(sys.stdin); print((r.get("result", r) or {}).get("permission"))' 2>/dev/null ||
    echo "no answer within 5s"
}
v1_permission='{"jsonrpc":"2.0","id":1,"method":"access.requestPermission","params":{}}'
legacy_permission='{"action":"requestPermission","version":6}'
legacy_url="${url%/api/v1}/"
check "access.requestPermission from an unlisted origin" \
  "$(permission "$url" https://evil.example "$v1_permission")" "denied"
check "legacy requestPermission from an unlisted origin" \
  "$(permission "$legacy_url" https://evil.example "$legacy_permission")" "denied"
check "access.requestPermission from $origin" "$(permission "$url" "$origin" "$v1_permission")" "granted"
check "legacy requestPermission from $origin" \
  "$(permission "$legacy_url" "$origin" "$legacy_permission")" "granted"

[ "$failures" -eq 0 ] || exit 1
echo "Smoke test passed."
