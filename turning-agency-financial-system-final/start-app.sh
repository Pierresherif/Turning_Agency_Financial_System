#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ is required. Install it from https://nodejs.org/ and run this file again."
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "Installing pnpm..."
  npm install --global pnpm
fi

if [ ! -d node_modules ]; then
  echo "Installing project dependencies (first run only)..."
  pnpm install
fi

if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. The demo dashboard works without credentials."
fi

echo "Starting Turning Agency Financial OS at http://localhost:3000"
( sleep 3; if command -v xdg-open >/dev/null 2>&1; then xdg-open http://localhost:3000; elif command -v open >/dev/null 2>&1; then open http://localhost:3000; fi ) >/dev/null 2>&1 &
pnpm dev
