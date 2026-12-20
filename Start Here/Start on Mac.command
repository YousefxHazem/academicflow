#!/bin/bash
# Double-click to start AcademicFlow. Nothing to install and no commands to type.
# The first start downloads Node.js and the libraries AcademicFlow needs (internet needed once).
APP="$(cd "$(dirname "$0")/.." && pwd)"
NODE_VERSION="v22.12.0"
cd "$APP" || exit 1
xattr -dr com.apple.quarantine "$APP" 2>/dev/null
fail() { echo; echo "$1"; read -r -p "Press Enter to close."; exit 1; }
clear
echo "AcademicFlow is starting. Keep this window open while you use it."
echo

# 1. Node.js 20 or newer: a private copy in the AcademicFlow folder, the one on this Mac, or download one.
if [ -x "$APP/runtime/node/bin/node" ]; then
  export PATH="$APP/runtime/node/bin:$PATH"
elif ! command -v node >/dev/null 2>&1 || [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 20 ]; then
  case "$(uname -m)" in arm64) PLATFORM="darwin-arm64" ;; *) PLATFORM="darwin-x64" ;; esac
  [ "$(uname -s)" = "Linux" ] && PLATFORM="linux-x64"
  echo "First start: downloading Node.js (about 45 MB, once only)..."
  mkdir -p "$APP/runtime"
  curl -fL --progress-bar "https://nodejs.org/dist/$NODE_VERSION/node-$NODE_VERSION-$PLATFORM.tar.gz" -o "$APP/runtime/node.tar.gz" \
    || fail "The download failed. Check the internet connection and double-click again."
  tar -xzf "$APP/runtime/node.tar.gz" -C "$APP/runtime" || fail "Could not unpack Node.js. Double-click again."
  rm -f "$APP/runtime/node.tar.gz"
  mv "$APP/runtime/node-$NODE_VERSION-$PLATFORM" "$APP/runtime/node"
  export PATH="$APP/runtime/node/bin:$PATH"
fi

# 2. Libraries and the website, installed and built once.
if [ ! -d server/node_modules ] || [ ! -d client/node_modules ] || [ ! -f client/dist/index.html ]; then
  echo "First start: installing AcademicFlow (a few minutes)..."
  npm run setup || fail "Installing failed. Check the internet connection and double-click again."
fi

# 3. Stop a copy that is still running, then start. The browser opens by itself.
for PORT in 5000 27027; do
  OLD="$(lsof -ti tcp:$PORT -sTCP:LISTEN 2>/dev/null)"
  if [ -n "$OLD" ]; then kill $OLD 2>/dev/null; sleep 2; fi
done
echo
echo " AcademicFlow will open at http://localhost:5000"
echo " Sign in as teacher.asu@academicflow.bh / Password123! (or use the buttons on the login page)"
echo " The first start also downloads the built-in database, so it can take a minute."
echo " To stop AcademicFlow, close this window."
echo
npm run local
read -r -p "AcademicFlow stopped. Press Enter to close."
