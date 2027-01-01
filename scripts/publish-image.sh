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
# Names the image after its contents, so that other commits do not restart what runs it.
tag="$(git ls-tree HEAD "$dockerfile" "$@" | sha256sum | cut -c1-16)"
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
