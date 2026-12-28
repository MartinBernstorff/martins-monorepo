#!/usr/bin/env bash
# Deploys the current commit to nero. Explained in docs/deploy.md.
set -euo pipefail

host="${COURSES_HOST:-ubuntu@nero}"
checkout=.local/share/courses
here="$(cd "$(dirname "$0")" && pwd)"
cd "$here/../../.."

if [ -n "$(git status --porcelain)" ]; then
  echo "Commit your changes first: a deploy sends the current commit." >&2
  exit 1
fi

ssh_options=(-o BatchMode=yes -o ConnectTimeout=15 -o ServerAliveInterval=15 -o StrictHostKeyChecking=yes -o "UserKnownHostsFile=$here/known_hosts")
export GIT_SSH_COMMAND="ssh ${ssh_options[*]}"

# shellcheck disable=SC2029
ssh "${ssh_options[@]}" "$host" "git init --quiet --initial-branch=nero $checkout"
git push --quiet --force "$host:$checkout" HEAD:refs/heads/incoming
rsync --archive --delete --rsh "$GIT_SSH_COMMAND" apps/courses/dist/ "$host:$checkout/.git/courses-dist/"
ssh "${ssh_options[@]}" "$host" bash -s <"$here/on-nero.sh"
