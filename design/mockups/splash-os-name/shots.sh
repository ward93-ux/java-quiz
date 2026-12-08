#!/bin/sh
# Пересборка PNG для вариантов имени. Требуется headless Chrome ($CHROME).
set -eu
cd "$(dirname "$0")"
CHROME="${CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell}"
[ -x "$CHROME" ] || { echo "Нет headless Chrome: $CHROME" >&2; exit 1; }
shot() { # v w h theme out
  "$CHROME" --headless --no-sandbox --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=2 --window-size="$2,$3" \
    --virtual-time-budget=2600 --screenshot="$5" \
    "file://$PWD/splash-$1.html?shot=1&w=$2&theme=$4" >/dev/null 2>&1
  echo "  $5"
}
for v in a b c; do
  echo "splash-$v"
  shot "$v" 430 932 dark  "splash-$v-dark-430.png"
  shot "$v" 320 932 dark  "splash-$v-dark-320.png"
  shot "$v" 390 844 light "splash-$v-light-390.png"
done
