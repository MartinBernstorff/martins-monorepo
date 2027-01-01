#!/usr/bin/env bash
# Builds the image, and checks that it compiles a skill from notes that it cannot change.
set -euo pipefail

cd "$(dirname "$0")/../../.."
folder="$(mktemp --directory)"
trap 'rm -rf "$folder"' EXIT
mkdir "$folder/notes" "$folder/skills"
echo "Use a tracer bullet." >"$folder/notes/@plan.md"

docker build --platform linux/amd64 --file crates/documator/Dockerfile --tag documator:check .
# As the user who runs this, who must be able to delete what it writes.
docker run --rm --user "$(id -u):$(id -g)" --read-only --cap-drop ALL --volume "$folder/notes:/notes:ro" --volume "$folder/skills:/skills" \
  documator:check --quiet skills /notes /skills
grep --quiet "tracer bullet" "$folder/skills/plan/SKILL.md"
echo "The image works."
