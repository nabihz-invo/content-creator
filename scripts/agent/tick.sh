#!/usr/bin/env bash
# P8-T25: the queue check on macOS / Linux (launchd runs it every 30 minutes; see install-schedule.sh).
set -euo pipefail
cd "$(dirname "$0")/../.."
NODE="${NODE_BIN:-$(command -v node || echo /opt/homebrew/bin/node)}"
exec "$NODE" --env-file=workers/.env scripts/agent/tick.mjs "$@"
