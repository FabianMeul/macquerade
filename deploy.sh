#!/usr/bin/env bash
# Usage: ./deploy.sh <deck-ip>
#    or: DECK_IP=<deck-ip> ./deploy.sh
# Builds the plugin and deploys it to the Steam Deck over SSH.
set -euo pipefail

DECK_IP="${1:-${DECK_IP:-}}"
DECK_USER="${DECK_USER:-deck}"
PLUGIN_DIR="~/homebrew/plugins/macquerade"

if [[ -z "$DECK_IP" ]]; then
  echo "Error: no Deck IP given." >&2
  echo "Usage: ./deploy.sh <deck-ip>" >&2
  echo "   or: DECK_IP=<deck-ip> ./deploy.sh" >&2
  exit 1
fi

echo "Building..."
npm run build

echo "Copying to /tmp on Deck..."
scp plugin.json main.py package.json dist/index.js "${DECK_USER}@${DECK_IP}:/tmp/"

echo "Installing and restarting plugin loader..."
ssh -t "${DECK_USER}@${DECK_IP}" "
  sudo mkdir -p ${PLUGIN_DIR}/dist &&
  sudo cp /tmp/plugin.json /tmp/main.py /tmp/package.json ${PLUGIN_DIR}/ &&
  sudo cp /tmp/index.js ${PLUGIN_DIR}/dist/ &&
  sudo systemctl restart plugin_loader &&
  echo 'Done — plugin reloaded.'
"
