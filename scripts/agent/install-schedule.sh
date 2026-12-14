#!/usr/bin/env bash
# P8-T25: install (or --remove) the 30-minute queue check on this Mac as a launchd agent.
# It runs only while this user is logged in; a sleeping Mac catches up on wake.
#   bash scripts/agent/install-schedule.sh [--remove]
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
LABEL="me.aiphin.agent-tick"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
if [ "${1:-}" = "--remove" ]; then rm -f "$PLIST"; echo "removed $LABEL"; exit 0; fi
NODE="$(command -v node)"
mkdir -p "$HOME/Library/LaunchAgents" "$REPO/logs/agent"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$REPO/scripts/agent/tick.sh</string></array>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$(dirname "$NODE"):/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin</string>
    <key>NODE_BIN</key><string>$NODE</string>
  </dict>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>StandardOutPath</key><string>$REPO/logs/agent/launchd.out.log</string>
  <key>StandardErrorPath</key><string>$REPO/logs/agent/launchd.err.log</string>
</dict></plist>
PL
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "installed $LABEL: every 30 minutes, logs in $REPO/logs/agent/"
