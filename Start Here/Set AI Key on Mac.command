#!/bin/bash
# Double-click to save your AI key (Claude or Google Gemini) for content generation.
APP="$(cd "$(dirname "$0")/.." && pwd)"
[ -x "$APP/runtime/node/bin/node" ] && export PATH="$APP/runtime/node/bin:$PATH"
cd "$APP" || exit 1
if ! command -v node >/dev/null 2>&1; then echo "Double-click Start on Mac once first, so Node.js is set up."; read -r -p "Press Enter to close."; exit 1; fi
node server/scripts/setkey.js
read -r -p "Press Enter to close."
