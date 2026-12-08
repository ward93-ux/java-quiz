#!/bin/sh
# Пересборка PNG для splash-логотипа.
# Требуется chrome-headless-shell (headless Chrome). Путь можно задать через $CHROME.
set -eu
cd "$(dirname "$0")"

CHROME="${CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1228/chrome-headless-shell-mac-arm64/chrome-headless-shell}"

if [ ! -x "$CHROME" ]; then
  echo "Не найден headless Chrome: $CHROME" >&2
  echo "Укажите путь: CHROME=/path/to/chrome-headless-shell ./shots.sh" >&2
  exit 1
fi

shot() { # file width height theme out
  "$CHROME" --headless --no-sandbox --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=2 --window-size="$2,$3" \
    --virtual-time-budget=2600 --screenshot="$5" \
    "file://$PWD/$1?shot=1&w=$2&theme=$4" >/dev/null 2>&1
  echo "  $5"
}

for n in 1 2 3; do
  echo "splash-$n"
  shot "splash-$n.html" 430 932 dark  "splash-$n-dark-430.png"
  shot "splash-$n.html" 320 932 dark  "splash-$n-dark-320.png"
  shot "splash-$n.html" 390 844 light "splash-$n-light-390.png"
done

echo "Готово. Кадр выхода (splash-1-exit.png) снимается Playwright:"
echo "  клик по #b-exit и screenshot через ~40 мс."
