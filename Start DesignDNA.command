#!/bin/bash
# Double-click to start DesignDNA. Closing this window stops the app.
cd "$(dirname "$0")" || exit 1
PORT=3000
URL="http://localhost:$PORT"

# Find Node.js (Finder launches don't load your shell profile).
for d in "$HOME/.local/node/bin" /opt/homebrew/bin /usr/local/bin "$HOME/.volta/bin" "$HOME/.nvm/versions/node"/*/bin; do
  [ -x "$d/node" ] && export PATH="$d:$PATH" && break
done
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js bulunamadı / Node.js not found. Install it from https://nodejs.org and try again."
  read -n 1 -s -r -p "Press any key to close..."; exit 1
fi

# Already running? Just open the browser.
if curl -s -o /dev/null "$URL"; then
  echo "DesignDNA zaten çalışıyor: $URL"; open "$URL"; exit 0
fi
if lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port $PORT başka bir uygulama tarafından kullanılıyor. Onu kapatıp tekrar deneyin."
  read -n 1 -s -r -p "Press any key to close..."; exit 1
fi

# Build once if needed.
if [ ! -f .next/BUILD_ID ]; then
  echo "İlk çalıştırma: derleniyor (1-2 dk)..."
  npm run build || { read -n 1 -s -r -p "Build failed. Press any key..."; exit 1; }
fi
# Playwright's Chromium is required for analysis.
if ! ls "$HOME/Library/Caches/ms-playwright" 2>/dev/null | grep -q '^chromium'; then
  echo "Chromium indiriliyor..."; npx playwright install chromium
fi

echo "DesignDNA başlatılıyor → $URL  (durdurmak için bu pencereyi kapatın / Ctrl+C)"
( for i in $(seq 1 60); do curl -s -o /dev/null "$URL" && { open "$URL"; break; }; sleep 1; done ) &
exec npx next start -p $PORT
