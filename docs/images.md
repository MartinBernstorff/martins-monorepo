# Container images

On `main`, after the checks pass, CI publishes these to GitHub's container registry:

| Image                                    | Built from                                                   |
| ---------------------------------------- | ------------------------------------------------------------ |
| `ghcr.io/martinbernstorff/modo`          | [`apps/modo`](../apps/modo/docs/image.md)                    |
| `ghcr.io/martinbernstorff/anki-server`   | [`apps/anki-server`](../apps/anki-server/docs/README.md)     |
| `ghcr.io/martinbernstorff/obsidian-sync` | [`apps/obsidian-sync`](../apps/obsidian-sync/docs/README.md) |
| `ghcr.io/martinbernstorff/documator-cli` | [`crates/documator`](../crates/documator/docs/README.md)     |

- A tag is a hash of the files that an image is built from, and is never built twice. The workflow's summary shows each tag
- The private `infra` repository pins a tag for each image, except Modo's, which it follows
- Each project's `image` task builds its image and checks that it works. It needs Docker
- Packages start out private. Keep `obsidian-sync` private, because Obsidian's client is not open source

To add an image, give its project an `image` task and add it to `publish-images` in `.github/workflows/ci.yml`.
