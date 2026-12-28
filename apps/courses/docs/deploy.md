# Deploying courses

Courses runs on nero, my VPS, as the systemd user service `courses`. `tailscale serve` opens it to the tailnet on
port 3790.

Pushing to `main` deploys it when something in the app changed: CI runs `courses:deploy`. To deploy the current commit
yourself, run `moon run courses:deploy` on a device in the tailnet.

A deploy (`deploy/deploy.sh`, then `deploy/on-nero.sh` on nero):

1. Checks and builds the app, then sends the commit and `dist/` to nero.
2. Waits up to 10 minutes for lessons that are being written, then stops the server.
3. Commits the lessons and topics written on nero, and replays them on top of the new commit.
4. Installs dependencies, starts the server and checks that it answers.

To roll back, revert the commit on `main`.

## Courses on nero

`~/.local/share/courses` on nero is a git checkout, and the server uses `apps/courses/courses` in it. Its branch `nero`
is the deployed commit plus what was written there. A deploy never pushes that anywhere, because this repository is
public. `progress.json` and `*.private.md` are not in git, so they exist only on nero.

To add lessons from nero to the repository, copy them on an up-to-date branch, read the diff and commit it:

```sh
rsync -a --exclude progress.json --exclude '*.private.md' \
  ubuntu@nero:.local/share/courses/apps/courses/courses/ apps/courses/courses/
```

A deploy fails without changing the courses if one was edited differently on nero and in the repository. The old
version keeps running. To resolve it, on nero:

```sh
cd ~/.local/share/courses
git rebase --onto incoming deployed nero   # fix the conflicts, then `git rebase --continue`
git branch --force deployed incoming
```

Then deploy again.

## Letting CI deploy

CI joins the tailnet without a stored secret. Until this is set up, it skips the deploy with a warning.

1. Add an OpenID Connect credential under
   [trust credentials](https://console.tailscale.com/admin/settings/trust-credentials), with write access to auth keys
   and `tag:ci`, like the one for the infra repository:
   - **Issuer**: GitHub
   - **Subject**: the output of the command below
   - **Custom claim**: `workflow_ref` =
     `MartinBernstorff/martins-monorepo/.github/workflows/ci.yml@refs/heads/main`
2. Save its IDs, which are not secret:

```sh
gh api repos/MartinBernstorff/martins-monorepo \
  --jq '"repo:\(.owner.login)@\(.owner.id)/\(.name)@\(.id):ref:refs/heads/main"'
gh variable set TAILSCALE_CLIENT_ID --body <client-id>
gh variable set TAILSCALE_AUDIENCE --body <audience>
```

`tag:ci` logs in to nero as `ubuntu`, which has root through sudo. Anything that reaches `main` here, including
Renovate's automatic merges, can then run code on nero.
