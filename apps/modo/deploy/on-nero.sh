#!/usr/bin/env bash
# Runs on nero, sent there by deploy.sh.
set -euo pipefail

cd ~/.local/share/modo
XDG_RUNTIME_DIR="/run/user/$(id -u)"
export XDG_RUNTIME_DIR
port=3791
unit=~/.config/systemd/user/modo.service

if [ -e "$unit" ]; then
  systemctl --user stop modo.service
  # Whatever fails below, the server comes back.
  trap 'systemctl --user start modo.service' EXIT
fi

git reset --quiet --hard incoming

version() { sed -n "s/^$1 = \"\(.*\)\"$/\1/p" .prototools; }
mise=~/.local/bin/mise
tools=("node@$(version node)" "pnpm@$(version pnpm)")
"$mise" install --quiet "${tools[@]}"
CI=true "$mise" exec "${tools[@]}" -- pnpm install --frozen-lockfile --prod --filter '@martins-monorepo/modo...' --reporter=silent
rsync --archive --delete .git/modo-dist/ apps/modo/dist/

mkdir -p "$(dirname "$unit")"
sed "s|@NODE@|$("$mise" where "${tools[0]}")/bin/node|" apps/modo/deploy/modo.service >"$unit"
systemctl --user daemon-reload
systemctl --user enable --quiet modo.service
trap - EXIT
systemctl --user restart modo.service
tailscale serve --bg --https="$port" "http://127.0.0.1:$port" >/dev/null
tailscale serve --service=svc:modo --https=443 "http://127.0.0.1:$port" >/dev/null
tailscale serve --service=svc:modo --http=80 "http://127.0.0.1:$port" >/dev/null

for _ in $(seq 20); do
  if curl --silent --fail --output /dev/null "http://127.0.0.1:$port/api/boards"; then
    echo "Deployed $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 1
done
journalctl --user --unit modo.service --lines 30 --no-pager >&2
echo "The server does not answer." >&2
exit 1
