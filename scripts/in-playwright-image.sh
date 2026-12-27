#!/usr/bin/env bash
# Runs a command of this checkout in Playwright's image: its Firefox and WebKit, with the system
# libraries they need. CI's browser tests use it, as installing those on each run takes over a
# hundred packages from Ubuntu's servers, which are now and then too slow to finish in time.
set -euo pipefail

# The version is playwright-core's, which opens no other's browsers (test/dependencies.test.ts).
# Its digest: `docker buildx imagetools inspect mcr.microsoft.com/playwright:v<version>-resolute`.
image=mcr.microsoft.com/playwright:v1.66.1-resolute@sha256:07fc423d482c7c7f6d901f2f0ed3b1c8d091210f10d413a4ea03d8d3a24ec8d7

# Bun is this machine's, by the path it gives itself (`bun` may be a version manager's shim): the
# image has none. `--ipc=host`, as a container's own shared memory is too small for a browser;
# `--init`, so the processes one leaves behind are ended; no core dumps, as WebKit's pages can crash
# while they close, and each would write gigabytes into the checkout.
exec docker run --rm --init --ipc=host --ulimit core=0 \
  --volume "$PWD:$PWD" --workdir "$PWD" \
  --volume "$(bun -p process.execPath):/usr/local/bin/bun:ro" \
  --env CI --env E2E_BROWSER --env E2E_ARTIFACTS_DIR --env E2E_TRACE \
  "$image" "$@"
