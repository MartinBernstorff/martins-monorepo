#!/usr/bin/env bash
# Builds the image, and checks that Modo runs in it the way Kubernetes runs it and keeps its data.
set -euo pipefail

cd "$(dirname "$0")/../../.."
image=modo:check
container="modo-check-$$"
volume="$container"
trap 'docker rm --force "$container" >/dev/null 2>&1 || true; docker volume rm "$volume" >/dev/null 2>&1 || true' EXIT

docker build --platform linux/amd64 --file apps/modo/Dockerfile --tag "$image" .
docker volume create "$volume" >/dev/null

start() {
  docker run --detach --name "$container" --read-only --tmpfs /tmp --cap-drop ALL \
    --volume "$volume:/data" --publish 127.0.0.1::3791 "$image" >/dev/null
  url="http://$(docker port "$container" 3791/tcp)"
  for _ in $(seq 30); do
    if curl --silent --fail --output /dev/null "$url/api/boards"; then return; fi
    sleep 1
  done
  docker logs "$container" >&2
  echo "Modo does not answer." >&2
  exit 1
}

start
curl --silent --fail --output /dev/null "$url/"
id="$(cat /proc/sys/kernel/random/uuid)"
curl --silent --show-error --fail --output /dev/null --header 'content-type: application/json' \
  --data "{\"id\":\"$id\",\"title\":\"Kept\"}" "$url/api/boards"

docker stop --time 20 "$container" >/dev/null
code="$(docker inspect --format '{{.State.ExitCode}}' "$container")"
# 130 is how Node exits when Effect has shut everything down.
if [ "$code" != 130 ] && [ "$code" != 0 ]; then
  echo "Modo stopped with code $code instead of shutting down." >&2
  exit 1
fi
docker rm "$container" >/dev/null

start
curl --silent --fail "$url/api/boards" | grep --quiet "$id"
echo "The image works, and keeps its data."
