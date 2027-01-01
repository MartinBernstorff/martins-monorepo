# Deploying courses

Courses runs on nero, my VPS, as the systemd user service `courses`. `tailscale serve` opens it to the tailnet on
port 3790.

Pushing to `main` deploys it when something in the app changed: CI runs `courses:deploy`. To deploy the current commit
yourself, run `moon run courses:deploy` on a device in the tailnet.

A deploy (`deploy/deploy.sh`, then `deploy/on-nero.sh` on nero):

1. Checks and builds the app, then sends the commit and `dist/` to nero.
2. Waits up to 10 minutes for lessons that are being written, then stops the server.
3. Installs dependencies, starts the server and checks that it answers.

To roll back, revert the commit on `main`.

## The image

CI also publishes an [image](../../../docs/images.md) that will replace this. `courses:image` builds it and checks that it
starts, and commits and pushes what changes. It does not contain Claude Code, which is not open source. Whatever runs the
image must provide it, and set `COURSES_CLAUDE` to its path and `CLAUDE_CODE_OAUTH_TOKEN` to a token from
`claude setup-token`.

## Courses on nero

`~/.local/share/courses` on nero is a checkout of this repository, and each deploy resets it. The courses are separate: a
clone of the private `courses-data` in `~/.local/share/courses-data`, which a deploy never touches. The server commits
and pushes there, as described in [README.md](README.md#data).

It pushes with a deploy key, `~/.ssh/courses-data`, that can only write to `courses-data`. To set it up on a new machine:

```sh
ssh-keygen -t ed25519 -N '' -C 'courses on nero' -f ~/.ssh/courses-data
gh repo deploy-key add ~/.ssh/courses-data.pub -R MartinBernstorff/courses-data --title 'courses on nero' --allow-write
git clone -c core.sshCommand='ssh -i ~/.ssh/courses-data -o IdentitiesOnly=yes -o BatchMode=yes' \
  git@github.com:MartinBernstorff/courses-data.git ~/.local/share/courses-data
```

GitHub's host key must be in `known_hosts`, because the server can't answer SSH's question about it.

## When syncing fails

`journalctl --user --unit courses` on nero says why. If the same lines changed on both sides:

```sh
systemctl --user stop courses
cd ~/.local/share/courses-data
git pull --rebase   # fix the conflicts, then `git rebase --continue`
systemctl --user start courses
```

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
