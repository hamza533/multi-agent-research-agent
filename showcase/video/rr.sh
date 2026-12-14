#!/usr/bin/env bash
# Run a command in the Remotion container. Usage: ./rr.sh '<shell command>'
V="$(cd "$(dirname "$0")" && pwd)"
MSYS_NO_PATHCONV=1 docker run --rm -v "$V:/work" -w /work --shm-size=2g mcr.microsoft.com/playwright:v1.65.1-noble bash -c "export BROWSER=\$(ls -d /ms-playwright/chromium_headless_shell-*/chrome-headless-shell-linux64/chrome-headless-shell | head -1); $1"
