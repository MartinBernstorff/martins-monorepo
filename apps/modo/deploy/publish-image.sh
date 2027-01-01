#!/usr/bin/env bash
# Publishes the image and the manifests that run it, which Flux on nero follows. See docs/image.md.
set -euo pipefail

cd "$(dirname "$0")/../../.."
tag="$(bash scripts/publish-image.sh modo apps/modo/Dockerfile . \
  package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json apps/modo packages)"

manifests="$(mktemp --directory)"
trap 'rm -r "$manifests"' EXIT
sed "s|IMAGE_TAG|$tag|" apps/modo/deploy/kubernetes/modo.yaml >"$manifests/modo.yaml"
flux push artifact "oci://ghcr.io/martinbernstorff/modo-deploy:main" --path "$manifests" \
  --source "https://github.com/MartinBernstorff/martins-monorepo" --revision "main@sha1:$(git rev-parse HEAD)"
