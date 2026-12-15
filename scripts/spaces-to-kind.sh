#!/bin/sh
# Turns every note tagged `#space` into a note tagged `kind:space`, one revision per note: the bare
# tag stops being a Space. Safe to run twice (the second run finds nothing). Uses `pad`, so it
# follows `pad login` or PAD_URL and PAD_TOKEN.
set -eu

changed=0
for id in $(pad ls '#space' --limit 1000 --json | jq -r '.[].id'); do
  pad set "$id" --add-tag kind:space --remove-tag space > /dev/null
  changed=$((changed + 1))
done
echo "$changed note(s) now tagged kind:space"
