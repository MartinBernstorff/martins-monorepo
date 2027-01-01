#!/usr/bin/env bash
# Publishes the image and the manifests that run it, which Flux on nero follows. See docs/image.md.
set -euo pipefail

cd "$(dirname "$0")/../../.."
registry=ghcr.io/martinbernstorff
revision="$(git rev-parse HEAD)"
# Names the image after its contents, so that other commits do not restart Modo.
tag="$(git ls-tree HEAD package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json apps/modo packages/ |
  sha256sum | cut -c1-16)"

# Distinguishes "missing" from other failures, which a build would not fix.
if found="$(docker manifest inspect "$registry/modo:$tag" 2>&1)"; then
  echo "$registry/modo:$tag exists"
elif grep --quiet --ignore-case --extended-regexp 'manifest unknown|not found|denied' <<<"$found"; then
  docker build --platform linux/amd64 --file apps/modo/Dockerfile --tag "$registry/modo:$tag" \
    --label "org.opencontainers.image.source=https://github.com/MartinBernstorff/martins-monorepo" \
    --label "org.opencontainers.image.revision=$revision" .
  docker push "$registry/modo:$tag"
else
  echo "$found" >&2
  exit 1
fi

manifests="$(mktemp --directory)"
trap 'rm -r "$manifests"' EXIT
sed "s|IMAGE_TAG|$tag|" apps/modo/deploy/kubernetes/modo.yaml >"$manifests/modo.yaml"
flux push artifact "oci://$registry/modo-deploy:main" --path "$manifests" \
  --source "https://github.com/MartinBernstorff/martins-monorepo" --revision "main@sha1:$revision"
