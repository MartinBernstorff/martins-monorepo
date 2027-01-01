# anki-server

Runs desktop Anki with [AnkiConnect](https://git.sr.ht/~foosoft/anki-connect), headless, for
[anki-swiper](../../anki-swiper/docs/README.md). CI publishes it as `ghcr.io/martinbernstorff/anki-server`. Mine runs on a
server that only my own devices can reach, set up in the private `infra` repository.

AnkiConnect reads and changes the whole collection, so do not expose it to the internet.

| Variable                | Meaning                                                                             |
| ----------------------- | ----------------------------------------------------------------------------------- |
| `ANKICONNECT_API_KEY`   | Required. What clients must send, at least 32 random bytes (`openssl rand -hex 32`) |
| `ANKIWEB_USER`, `_PASS` | AnkiWeb login, only used while the profile has no sync key                          |
| `SENTRY_DSN`            | Where to report errors. Without it, nothing is reported                             |

Anki listens on port 8765 and keeps its data in `/data`. The container can run as root or as user 1000.

## How it works

- At every start `image/boot.sh` creates Anki's profile if there is none, copies the add-ons from the image
  and writes AnkiConnect's config. Allowed web origins are in `image/write_ankiconnect_config.py`
- `addon/` logs in to AnkiWeb when the profile has no sync key yet. The first start downloads the
  collection, and then the media in the background
- AnkiWeb holds the authoritative collection. A full sync always downloads and never uploads
- Answers sync 30 seconds after the last one, and when Anki stops. Give it a few minutes to stop
- `image/supervise.py` stops Anki when it hangs and exits, so that the container is started again. Look for `watchdog:`
  in the logs
- Errors go to Sentry without card content or secrets

To change the AnkiWeb login, delete the data. Anki then logs in again and downloads everything.

## Test

`moon run anki-server:image` builds the image and runs `scripts/smoke.sh` against it. CI does this for every change.

Against a running server:

```sh
export ANKI_SERVER_URL=https://<host>.<tailnet>.ts.net:8765
export ANKICONNECT_API_KEY=<key>
sh scripts/smoke.sh                # AnkiConnect answers, and checks the key and the origin
python3 scripts/smoke_sync.py      # the collection and media arrived from AnkiWeb
```

`sh scripts/run-local.sh` builds the image and starts it on http://localhost:8766, with the settings in
`~/.config/anki-swiper/local.env` and the data in `~/anki-swiper-data`. `smoke_full_download.py` and
`smoke_idle_sync.py` change data, so run them only against that container.
