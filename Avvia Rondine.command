#!/bin/zsh
# Doppio clic per avviare Rondine: installa la libreria di Claude la prima volta, avvia il server e apre il browser.
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then echo "Serve Node.js 22 o più recente: https://nodejs.org"; read; exit 1; fi
[ -d node_modules/@anthropic-ai/sdk ] || npm install --omit=dev
(sleep 1.5; open "http://localhost:8788") &
node server.mjs
