#!/bin/sh
# Runs boot.sh as `anki`. As root, it first makes the data dir writable for `anki`.
# Never add `set -x`: the environment carries secrets.
set -eu

export HOME=/home/anki USER=anki LOGNAME=anki
if [ "$(id -u)" -ne 0 ]; then
  exec /opt/anki/bin/boot.sh
fi

data_dir="${ANKI_DATA_DIR:-/data}"
mkdir -p "$data_dir"
# A fresh volume is owned by root. Only recurse when the top dir is not ours yet: the data
# dir holds ~1 GB of media.
if [ "$(stat -c %u "$data_dir")" != "$(id -u anki)" ]; then
  chown -R anki:anki "$data_dir"
fi

exec setpriv --reuid=anki --regid=anki --init-groups /opt/anki/bin/boot.sh
