# obsidian-sync

Keeps a folder in sync with an Obsidian Sync vault, in both directions, with Obsidian's own
[headless client](https://www.npmjs.com/package/obsidian-headless). CI publishes it as
`ghcr.io/martinbernstorff/obsidian-sync`. That package must stay private, because Obsidian's client is not open source.

| Variable                  | Meaning                                                        |
| ------------------------- | -------------------------------------------------------------- |
| `OBSIDIAN_AUTH_TOKEN`     | Login, from `~/.obsidian-headless/auth_token` after `ob login` |
| `OBSIDIAN_VAULT`          | Name of the vault                                              |
| `OBSIDIAN_VAULT_PASSWORD` | Only if the vault is end-to-end encrypted                      |

The notes are in `/vault`, and the client's state is in `/state`. Keep the two together.

- **Deleting a note in the folder deletes it on every device.** With its old state and an empty folder, the client would think
  that every note was deleted. So `start.sh` removes the state if the folder has no notes, and the client downloads them again
- **Run only one container for each folder**
- `healthcheck.mjs` succeeds if the client synced something, or found nothing to sync, in the last 10 minutes. The client checks
  every 30 seconds, and waits up to 5 minutes between attempts to reconnect. It keeps running when its login fails, so restarting
  it does not help
- The logs contain the names of notes

`moon run obsidian-sync:image` builds the image and checks what works without an account.
