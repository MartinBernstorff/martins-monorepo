# Desktop Anki + AnkiConnect, headless (Qt offscreen). See docs/README.md.
#
# Built for linux/amd64 (nero). On Apple Silicon it runs emulated.
#
# No credentials are baked in: the API key and the AnkiWeb login come from env vars at boot.

# trixie: the aarch64 Qt WebEngine wheels need glibc >= 2.39.
FROM python:3.12-slim-trixie

ARG ANKI_VERSION=26.9.3
# AnkiConnect from source (master), pinned. Update both together.
ARG ANKICONNECT_COMMIT=62fc13d107c2b02130e503749e9933495c6456fb

# Runtime libraries for Qt 6 / Qt WebEngine with the offscreen platform.
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    libasound2t64 \
    libdbus-1-3 \
    libdrm2 \
    libegl1 \
    libfontconfig1 \
    libgbm1 \
    libgl1 \
    libglib2.0-0t64 \
    libnspr4 \
    libnss3 \
    libpulse0 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxkbcommon0 \
    libxkbfile1 \
    libxrandr2 \
    libxtst6 \
  && rm -rf /var/lib/apt/lists/*

ARG SENTRY_SDK_VERSION=2.73.0

RUN pip install --no-cache-dir "aqt[qt]==${ANKI_VERSION}" "sentry-sdk==${SENTRY_SDK_VERSION}"

# Add-ons are staged under /opt/anki/addons21 in the image and copied into
# <data dir>/addons21 at every boot, so a new image always brings its own add-on code.
RUN mkdir -p /opt/anki/addons21/AnkiConnect \
  && curl -fsSL "https://git.sr.ht/~foosoft/anki-connect/archive/${ANKICONNECT_COMMIT}.tar.gz" \
    | tar -xz -C /tmp \
  && cp -r /tmp/anki-connect-${ANKICONNECT_COMMIT}/plugin/. /opt/anki/addons21/AnkiConnect/ \
  && rm -rf /tmp/anki-connect-*

# Server add-on: AnkiWeb login from env, unattended syncing. One module per behaviour.
COPY addon/ /opt/anki/addons21/anki_swiper_server/

COPY image/ /opt/anki/bin/

RUN useradd --create-home --uid 1000 --shell /usr/sbin/nologin anki \
  && mkdir -p /data \
  && chown anki:anki /data

ENV ANKI_DATA_DIR=/data \
  QT_QPA_PLATFORM=offscreen \
  QTWEBENGINE_DISABLE_SANDBOX=1 \
  QTWEBENGINE_CHROMIUM_FLAGS="--disable-gpu --no-sandbox" \
  PYTHONUNBUFFERED=1

VOLUME /data
EXPOSE 8765

# As root, it takes ownership of the data volume and then drops to `anki`. It can also start as `anki` (ID 1000).
ENTRYPOINT ["/opt/anki/bin/entrypoint.sh"]
