#!/usr/bin/env bash
# Builds the image and runs the smoke test against it, without an AnkiWeb login and without root, like in Kubernetes.
set -euo pipefail

cd "$(dirname "$0")/.."
container="anki-check-$$"
trap 'docker rm --force --volumes "$container" >/dev/null 2>&1 || true' EXIT

docker build --platform linux/amd64 --tag anki-server:check .
ANKICONNECT_API_KEY="$(openssl rand -hex 32)"
export ANKICONNECT_API_KEY
docker run --detach --name "$container" --user 1000:1000 --cap-drop ALL --security-opt no-new-privileges \
  --env ANKICONNECT_API_KEY --publish 127.0.0.1::8765 anki-server:check >/dev/null
ANKI_SERVER_URL="http://$(docker port "$container" 8765/tcp)"
export ANKI_SERVER_URL
if ! sh scripts/smoke.sh; then
  docker logs "$container" >&2
  exit 1
fi

docker stop --time 60 "$container" >/dev/null
code="$(docker inspect --format '{{.State.ExitCode}}' "$container")"
if [ "$code" = 1 ] || [ "$code" = 137 ]; then
  docker logs "$container" >&2
  echo "Anki stopped with code $code instead of closing." >&2
  exit 1
fi
