#!/usr/bin/env bash
# Builds the image and checks what works without an Obsidian account.
set -euo pipefail

cd "$(dirname "$0")"
docker build --platform linux/amd64 --tag obsidian-sync:check .
run() { docker run --rm --user 1000:1000 --cap-drop ALL "$@"; }

run obsidian-sync:check ob --help >/dev/null
if run obsidian-sync:check start.sh 2>/dev/null; then
  echo "It started without a login." >&2
  exit 1
fi
if run obsidian-sync:check node /usr/local/bin/healthcheck.mjs; then
  echo "It is healthy without having synced." >&2
  exit 1
fi
# shellcheck disable=SC2016
run obsidian-sync:check sh -c '
  mkdir -p /state/obsidian-headless/sync/vault
  echo "[$(date -u +%Y-%m-%dT%H:%M:%SZ)] Fully synced" >/state/obsidian-headless/sync/vault/sync.log
  node /usr/local/bin/healthcheck.mjs'
echo "The image works."
