#!/usr/bin/env bash
# Installs the built CLI and its skill for Claude Code and Codex. It names this Node, because a project may pin one that is too old.
set -euo pipefail

library=~/.local/share/modo-cli
mkdir -p "$library" ~/.local/bin
cp dist-cli/modo.mjs "$library/modo.mjs"
node="$(node -p process.execPath)"
printf '#!/bin/sh\nexec "%s" "%s" "$@"\n' "$node" "$library/modo.mjs" >~/.local/bin/modo
chmod +x ~/.local/bin/modo
echo "Installed ~/.local/bin/modo"

for skills in ~/.claude/skills ~/.agents/skills; do
  mkdir -p "$skills/modo"
  cp cli/SKILL.md "$skills/modo/SKILL.md"
  echo "Installed $skills/modo"
done

address=~/.config/modo/url
if [ ! -e "$address" ]; then
  echo "Now put Modo's address in $address"
fi
