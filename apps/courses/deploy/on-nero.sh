#!/usr/bin/env bash
# Runs on nero, sent there by deploy.sh.
set -euo pipefail

cd ~/.local/share/courses
XDG_RUNTIME_DIR="/run/user/$(id -u)"
export XDG_RUNTIME_DIR
port=3790
courses=apps/courses/courses
unit=~/.config/systemd/user/courses.service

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

if git rev-parse --quiet --verify deployed >/dev/null; then
  git add --all -- "$courses"
  git diff --cached --quiet || git commit --quiet --message "feat(courses): lessons written on nero"
  if ! git rebase --quiet --onto incoming deployed nero; then
    git rebase --abort
    echo "Lessons on nero conflict with the ones in the repository. See apps/courses/docs/deploy.md." >&2
    exit 1
  fi
else
  git reset --quiet --hard incoming
fi
git branch --force deployed incoming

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

for _ in $(seq 20); do
  if curl --silent --fail --output /dev/null "http://127.0.0.1:$port/api/courses"; then
    echo "Deployed $(git rev-parse --short deployed)"
    git log --format='Only on nero: %h %s' deployed..nero
    exit 0
  fi
  sleep 1
done
journalctl --user --unit courses.service --lines 30 --no-pager >&2
echo "The server does not answer." >&2
exit 1
