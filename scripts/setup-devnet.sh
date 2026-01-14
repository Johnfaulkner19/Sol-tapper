#!/usr/bin/env bash
# Optional shell wrapper: runs the Node provisioning script.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR/server"
echo "Installing server deps..."
npm install
echo "Running create_mint.js (this will create server/server-keypair.json, airdrop, create mint and mint tokens)..."
node create_mint.js
echo "Done. .env updated in server/.env. Start server with: npm start"
