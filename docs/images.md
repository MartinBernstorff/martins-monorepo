# Container images

On `main`, after the checks pass, CI publishes these to GitHub's container registry:

| Image                                    | Built from                                                   |
| ---------------------------------------- | ------------------------------------------------------------ |
| `ghcr.io/martinbernstorff/modo`          | [`apps/modo`](../apps/modo/docs/deploy.md)                   |
| `ghcr.io/martinbernstorff/courses`       | [`apps/courses`](../apps/courses/docs/deploy.md)             |
| `ghcr.io/martinbernstorff/anki-server`   | [`apps/anki-server`](../apps/anki-server/docs/README.md)     |
| `ghcr.io/martinbernstorff/obsidian`      | [`apps/obsidian-sync`](../apps/obsidian-sync/docs/README.md) |
| `ghcr.io/martinbernstorff/documator-cli` | [`crates/documator`](../crates/documator/docs/README.md)     |

- A tag is the time and the name of the last commit that changed the image, such as `20270101203454-0123456789ab`. An image is
  not built again for other commits
- This repository only builds the images. What runs them is in the private `infra` repository, where Flux switches to the
  newest tag by itself
- To roll back, revert the commit on `main`, which publishes a new image
- Each project's `image` task builds its image and checks that it works. It needs Docker
- **New packages are public**, because this repository is. `obsidian` must stay private, because Obsidian's client is not open
  source. It already existed, and its settings let this repository write to it

To add an image, give its project an `image` task and add it to `publish-images` in `.github/workflows/ci.yml`.
