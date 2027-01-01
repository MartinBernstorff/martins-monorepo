# Deploying modo

Modo runs in Kubernetes on nero, on port 3791 of the tailnet. The private `infra` repository has everything that runs it.

Merging to `main` deploys it when something in the app changed. CI publishes a new [image](../../../docs/images.md), Flux on nero
finds it within a minute, and starts it instead of the old one. CI needs no access to nero.

`modo:image` builds the image and checks that it starts, keeps its data across a restart and shuts down. It runs for pull
requests too.

To roll back, revert the commit on `main`. A server refuses a database from a newer version, so if the commit added a
migration, restore the copy from before it too.

## Restoring a backup

The database and its copies are in a folder on nero, and only there. On nero:

```sh
kubectl() { sudo k3s kubectl "$@"; }
kubectl -n flux-system patch kustomization cluster --type merge -p '{"spec": {"suspend": true}}' # or Flux starts Modo again
kubectl -n modo scale deployment modo --replicas 0
kubectl -n modo wait --for=delete pod -l app.kubernetes.io/name=modo
sudo -i # the folder is only for root
cd "$(k3s kubectl get pv "$(k3s kubectl -n modo get pvc modo-data -o jsonpath='{.spec.volumeName}')" -o jsonpath='{.spec.hostPath.path}{.spec.local.path}')"
mkdir replaced && mv modo.sqlite* replaced/
cp --preserve=ownership backups/daily-<date>.sqlite modo.sqlite
exit
kubectl -n modo scale deployment modo --replicas 1
kubectl -n flux-system patch kustomization cluster --type merge -p '{"spec": {"suspend": false}}'
```

SQLite keeps the newest changes in `modo.sqlite-wal`, so always move or copy that file together with `modo.sqlite`.
