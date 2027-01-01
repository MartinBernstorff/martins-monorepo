# Modo in Kubernetes

CI builds Modo as a container image and publishes it. nero does not use this yet: Modo still runs as
described in [deploy.md](deploy.md).

- `modo:image` builds the image and checks that it starts, keeps its data across a restart and shuts down. It runs for pull
  requests too.
- On `main`, CI publishes it as `ghcr.io/martinbernstorff/modo`. See [images.md](../../../docs/images.md).

What runs it, such as the volume and the tailnet address, is in the private infra repository.

To roll back, revert the commit on `main`. The warning about migrations in [deploy.md](deploy.md) applies here too.

## Copying the database

SQLite keeps the newest changes in `modo.sqlite-wal`, so `modo.sqlite` alone may be missing some. Stop the server first. It
then writes them back and deletes that file. If `modo.sqlite-wal` is still there afterwards, copy it together with
`modo.sqlite`.
