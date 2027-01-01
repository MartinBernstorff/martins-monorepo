#!/usr/bin/env bash
# Builds the image, and checks that it compiles a skill from notes that it cannot change.
set -euo pipefail

cd "$(dirname "$0")/../../.."
folder="$(mktemp --directory)"
trap 'rm -rf "$folder"' EXIT
mkdir "$folder/notes" "$folder/skills"
echo "Use a tracer bullet." >"$folder/notes/@plan.md"
chmod 755 "$folder" "$folder/notes"
chmod 777 "$folder/skills" # the image's user may not be the one who runs this

docker build --platform linux/amd64 --file crates/documator/Dockerfile --tag documator:check .
docker run --rm --read-only --cap-drop ALL --volume "$folder/notes:/notes:ro" --volume "$folder/skills:/skills" \
  documator:check --quiet skills /notes /skills
grep --quiet "tracer bullet" "$folder/skills/plan/SKILL.md"
echo "The image works."
