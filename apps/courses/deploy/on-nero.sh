#!/usr/bin/env bash
# Runs on nero, sent there by deploy.sh.
set -euo pipefail

cd ~/.local/share/courses
XDG_RUNTIME_DIR="/run/user/$(id -u)"
export XDG_RUNTIME_DIR
port=3790
data=~/.local/share/courses-data
unit=~/.config/systemd/user/courses.service

if ! git -C "$data" rev-parse --quiet --verify '@{upstream}' >/dev/null; then
  echo "$data is not a clone of the courses. See apps/courses/docs/deploy.md." >&2
  exit 1
fi

for _ in $(seq 120); do
  server="$(systemctl --user show --property MainPID --value courses.service)"
  if [ "$server" = 0 ] || ! pgrep --parent "$server" >/dev/null; then break; fi
  echo "Waiting for a lesson to be written"
  sleep 5
done
if [ "$server" != 0 ] && pgrep --parent "$server" >/dev/null; then
  echo "A lesson is still being written. Deploy again later." >&2
  exit 1
fi

if [ -e "$unit" ]; then
  systemctl --user stop courses.service
  # Whatever fails below, the server comes back.
  trap 'systemctl --user start courses.service' EXIT
fi

git reset --quiet --hard incoming

version() { sed -n "s/^$1 = \"\(.*\)\"$/\1/p" .prototools; }
mise=~/.local/bin/mise
tools=("node@$(version node)" "pnpm@$(version pnpm)")
"$mise" install --quiet "${tools[@]}"
CI=true "$mise" exec "${tools[@]}" -- pnpm install --frozen-lockfile --prod --filter '@martins-monorepo/courses...' --reporter=silent
rsync --archive --delete .git/courses-dist/ apps/courses/dist/

mkdir -p "$(dirname "$unit")"
sed "s|@NODE@|$("$mise" where "${tools[0]}")/bin/node|" apps/courses/deploy/courses.service >"$unit"
systemctl --user daemon-reload
systemctl --user enable --quiet courses.service
trap - EXIT
systemctl --user restart courses.service
tailscale serve --bg --https="$port" "http://127.0.0.1:$port" >/dev/null
tailscale serve --service=svc:courses --https=443 "http://127.0.0.1:$port" >/dev/null
tailscale serve --service=svc:courses --http=80 "http://127.0.0.1:$port" >/dev/null

for _ in $(seq 20); do
  if curl --silent --fail --output /dev/null "http://127.0.0.1:$port/api/courses"; then
    echo "Deployed $(git rev-parse --short HEAD)"
    exit 0
  fi
  sleep 1
done
journalctl --user --unit courses.service --lines 30 --no-pager >&2
echo "The server does not answer." >&2
exit 1
