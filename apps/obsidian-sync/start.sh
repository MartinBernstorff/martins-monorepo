#!/bin/sh
set -eu
: "${OBSIDIAN_AUTH_TOKEN:?}" "${OBSIDIAN_VAULT:?}"
sync=$XDG_CONFIG_HOME/obsidian-headless/sync

# With its old state and an empty folder, the client would think that every note was deleted here, and
# delete them everywhere. Without the state, it downloads them again.
if [ -z "$(find /vault -name '*.md' -print -quit)" ]; then
    echo "The vault is empty, so downloading everything"
    rm -rf "$sync"
fi

if ! ob sync-status --path /vault >/dev/null 2>&1; then
    ob sync-setup --path /vault --vault="$OBSIDIAN_VAULT" --password="${OBSIDIAN_VAULT_PASSWORD:-}" \
        --device-name=nero
fi

# The health check reads this log, so it must only cover this run.
rm -f "$sync"/*/sync.log
exec ob sync --continuous --path /vault
