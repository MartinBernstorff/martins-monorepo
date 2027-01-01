# Modo in Kubernetes

CI builds Modo as a container image and publishes what is needed to run it. nero does not use this yet: Modo still runs as
described in [deploy.md](deploy.md).

- `modo:image` builds the image and checks that it starts, keeps its data across a restart and shuts down. It runs for pull
  requests too.
- On `main`, `deploy/publish-image.sh` then pushes two things to GitHub's container registry, with only the workflow's own token:
  - `ghcr.io/martinbernstorff/modo:<hash>`, the image. The hash covers the files it is built from, so a commit that changes none
    of them does not restart Modo.
  - `ghcr.io/martinbernstorff/modo-deploy:main`, the manifests in `deploy/kubernetes`, which name that image. Flux on nero can
    follow this tag, so CI needs no access to nero.

The namespace, its network policy, the volume `modo-data` and the tailnet address belong to the private infra repository.

To roll back, revert the commit on `main`. The warning about migrations in [deploy.md](deploy.md) applies here too.

## Copying the database

SQLite keeps the newest changes in `modo.sqlite-wal`, so `modo.sqlite` alone may be missing some. Stop the server first. It
then writes them back and deletes that file. If `modo.sqlite-wal` is still there afterwards, copy it together with
`modo.sqlite`.
