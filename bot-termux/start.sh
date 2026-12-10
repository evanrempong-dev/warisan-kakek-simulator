#!/usr/bin/env bash
# Jalankan bot Warisan Kakek di Termux: wake-lock + bot.
# Database Firebase, web GitHub Pages — tidak perlu tunnel.
# Pakai: bash start.sh   (Ctrl+C untuk berhenti)
cd "$(dirname "$0")" || exit 1
command -v termux-wake-lock >/dev/null 2>&1 && termux-wake-lock
trap 'command -v termux-wake-unlock >/dev/null 2>&1 && termux-wake-unlock' EXIT INT TERM
[ -f config.json ] || cp config.example.json config.json
if grep -q "NAMA-PROYEK" config.json; then
  echo "[start] Isi dulu firebaseUrl (dan telegramToken) di config.json"
  echo "        nano config.json"
  exit 1
fi
if [ ! -d node_modules ]; then
  echo "[start] npm install dulu (sekali saja)..."
  npm install || exit 1
fi
echo "[start] bot jalan. Pindai QR WhatsApp bila muncul."
node server.js
