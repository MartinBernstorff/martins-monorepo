#!/usr/bin/env bash
# Publishes an image to GitHub's container registry, unless it exists, and prints its tag. See docs/images.md.
# Usage: publish-image.sh <name> <Dockerfile> <context> <file or folder that it is built from>...
set -euo pipefail

name="$1" dockerfile="$2" context="$3"
shift 3
cd "$(dirname "$0")/.."

for path in "$dockerfile" "$@"; do
  git cat-file -e "HEAD:${path%/}" || { echo "$path is not in the repository" >&2; exit 1; }
done
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  echo "This needs the whole history, to find the last commit that changed the image" >&2
  exit 1
fi
# The time comes first, so that Flux can tell which image is newest. Commits that do not change the image keep its tag, and
# so do not restart what runs it.
tag="$(TZ=UTC git log -1 --format=%cd-%h --abbrev=12 --date=format-local:%Y%m%d%H%M%S -- "$dockerfile" "$@")"
image="ghcr.io/martinbernstorff/$name:$tag"

if answer="$(docker manifest inspect "$image" 2>&1)"; then
  echo "$image exists" >&2
elif grep --quiet --ignore-case --extended-regexp 'manifest unknown|name unknown|denied' <<<"$answer"; then
  # "denied" is also the answer for a package that does not exist yet.
  docker build --platform linux/amd64 --file "$dockerfile" --tag "$image" \
    --label "org.opencontainers.image.source=https://github.com/MartinBernstorff/martins-monorepo" \
    --label "org.opencontainers.image.revision=$(git rev-parse HEAD)" "$context" >&2
  docker push "$image" >&2
else
  echo "$answer" >&2
  exit 1
fi
echo "$tag"
