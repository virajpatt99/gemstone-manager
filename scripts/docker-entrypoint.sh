#!/bin/sh
# Docker entrypoint: resolve Debian Chromium, require system browser (no Sparticuz).
set -eu

resolve_chrome() {
  if [ -n "${CHROME_PATH:-}" ] && [ -x "$CHROME_PATH" ]; then
    echo "$CHROME_PATH"
    return 0
  fi
  for candidate in /usr/bin/chromium /usr/bin/chromium-browser /usr/bin/google-chrome-stable /usr/bin/google-chrome; do
    if [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

CHROME_BIN="$(resolve_chrome)" || {
  echo "ERROR: Debian Chromium executable not found. Install chromium in the image." >&2
  exit 1
}

export CHROME_PATH="$CHROME_BIN"
export REQUIRE_SYSTEM_CHROME=1
export PUPPETEER_EXECUTABLE_PATH="$CHROME_PATH"

echo "CHROME_PATH=$CHROME_PATH"
if "$CHROME_PATH" --version --no-sandbox --disable-gpu >/tmp/chrome-version.txt 2>&1; then
  echo "Chromium runtime probe OK: $(head -n 1 /tmp/chrome-version.txt)"
else
  echo "ERROR: Chromium failed --version" >&2
  cat /tmp/chrome-version.txt >&2 || true
  exit 1
fi

exec "$@"
