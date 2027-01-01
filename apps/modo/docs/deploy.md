# Deploying modo

Modo runs on nero as the systemd user service `modo`. `tailscale serve` opens it to the tailnet at
`https://modo.<tailnet>.ts.net`, and on nero's own port 3791.

The first address is a [Tailscale Service](https://tailscale.com/docs/features/tailscale-services). The private `infra`
repository defines `svc:modo` and lets nero host it.

Pushing to `main` deploys it when something in the app changed: CI runs `modo:deploy`, over the same connection as
[courses](../../courses/docs/deploy.md#letting-ci-deploy). To deploy the current commit yourself, run
`moon run modo:deploy` on a device in the tailnet.

A deploy (`deploy/deploy.sh`, then `deploy/on-nero.sh` on nero) checks and builds the app, sends the commit and `dist/` to
nero, installs dependencies, restarts the server and checks that it answers.

`~/.local/share/modo` on nero is a checkout of this repository, and each deploy resets it. The database is separate, in
`~/.local/share/modo-data`, which a deploy never touches.

To roll back, revert the commit on `main`. A server refuses a database from a newer version, so if the commit added a
migration, restore the copy from before it too.

## Restoring a backup

Copies are in `~/.local/share/modo-data/backups`, and only on nero. On nero:

```sh
systemctl --user stop modo
cd ~/.local/share/modo-data
mkdir replaced && mv modo.sqlite* replaced/
cp backups/daily-<date>.sqlite modo.sqlite
systemctl --user start modo
```
