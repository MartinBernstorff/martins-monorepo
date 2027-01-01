#!/bin/sh
# Build the image and (re)start the local Anki server container in the background.
# Data: ~/anki-swiper-data. Env: ~/.config/anki-swiper/local.env. Both outside the repo.
set -eu

image="${ANKI_SERVER_IMAGE:-anki-swiper-server}"
container="${ANKI_SERVER_CONTAINER:-anki-swiper-server}"
port="${ANKI_SERVER_PORT:-8766}"
data_dir="${ANKI_SERVER_DATA_DIR:-$HOME/anki-swiper-data}"
env_file="${ANKI_SERVER_ENV_FILE:-$HOME/.config/anki-swiper/local.env}"

if [ ! -f "$env_file" ]; then
  mkdir -p "$(dirname "$env_file")"
  (
    umask 077
    {
      echo "# Local Anki server settings. Keep this file out of the repo."
      echo "ANKICONNECT_API_KEY=$(openssl rand -hex 32)"
    } >"$env_file"
  )
  echo "Created $env_file with a new random API key."
fi

# Optional settings passed through from this shell (e.g. a short idle-sync delay for tests).
set --
for var in ANKI_SERVER_IDLE_SYNC_DELAY_SECONDS ANKI_SERVER_IDLE_SYNC_TEST ANKI_SERVER_IDLE_SYNC_TEST_HOLD_SECONDS \
  ANKI_SERVER_WATCHDOG_INTERVAL_SECONDS ANKI_SERVER_WATCHDOG_FAILURES ANKI_SERVER_WATCHDOG_STARTUP_SECONDS; do
  if eval "[ -n \"\${$var:-}\" ]"; then
    set -- "$@" -e "$var"
  fi
done

docker build --platform linux/amd64 -t "$image" "$(dirname "$0")/.."

mkdir -p "$data_dir"
docker rm -f "$container" >/dev/null 2>&1 || true
docker run -d \
  --name "$container" \
  --platform linux/amd64 \
  --restart unless-stopped \
  --env-file "$env_file" \
  "$@" \
  -v "$data_dir:/data" \
  -p "127.0.0.1:$port:8765" \
  "$image" >/dev/null

echo "Anki server: http://localhost:$port (container $container)"
echo "Logs: docker logs -f $container"
