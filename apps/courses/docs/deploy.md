# Deploying courses

Courses runs in Kubernetes on nero, and only the tailnet reaches it. The private `infra` repository has everything that runs it.

Merging to `main` deploys it when something in the app changed. CI publishes a new [image](../../../docs/images.md), Flux on nero
finds it within a minute, and starts it instead of the old one. That waits up to 10 minutes for lessons that are being written. CI
needs no access to nero.

`courses:image` builds the image and checks that it starts, and commits and pushes what changes. It runs for pull requests too.

To roll back, revert the commit on `main`.

## Claude Code

The image does not contain Claude Code, because the image is public and Claude Code is not open source. Whatever runs the image
must provide it, and set `COURSES_CLAUDE` to its path and `CLAUDE_CODE_OAUTH_TOKEN` to a token from `claude setup-token`.

## When syncing fails

The server's log says why. On nero:

```sh
kubectl() { sudo k3s kubectl -n courses "$@"; }
kubectl logs deployment/courses
```

If the same lines changed on both sides, fix it in the clone that the server uses. Do not change courses in the app meanwhile:

```sh
kubectl exec -it deployment/courses -- bash
cd /data/courses
git pull --rebase   # fix the conflicts, then `git rebase --continue`
```
