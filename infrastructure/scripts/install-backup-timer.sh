#!/usr/bin/env bash
set -euo pipefail

# Installs nexus-backup.timer as a systemd *user* unit (no sudo needed for the
# install itself). One-time prerequisite so it also runs with no terminal open:
#   sudo loginctl enable-linger "$USER"
# Check it:  systemctl --user list-timers nexus-backup.timer
# Logs:      journalctl --user -u nexus-backup.service

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
INFRA_DIR="$(dirname "$SCRIPT_DIR")"
ROOT_DIR="$(dirname "$INFRA_DIR")"
UNIT_DIR="$HOME/.config/systemd/user"

mkdir -p "$UNIT_DIR"
sed "s|__NEXUS_ROOT__|$ROOT_DIR|" "$INFRA_DIR/systemd/nexus-backup.service" > "$UNIT_DIR/nexus-backup.service"
cp "$INFRA_DIR/systemd/nexus-backup.timer" "$UNIT_DIR/nexus-backup.timer"
systemctl --user daemon-reload
systemctl --user enable --now nexus-backup.timer
systemctl --user list-timers nexus-backup.timer

if [ "$(loginctl show-user "$USER" -p Linger --value 2>/dev/null)" != "yes" ]; then
  echo
  echo "NOTE: linger is off — the timer only runs while you have a session open."
  echo "      Run once: sudo loginctl enable-linger $USER"
fi
