#!/bin/bash
# Waits for BACKUP_HOUR (local time, TZ=Asia/Jakarta in the container) and runs backup.sh, every
# day. A failed run is logged and tried again the next day; the container keeps running.
set -uo pipefail

hour="$(printf '%02d' "${BACKUP_HOUR:-2}")"
echo "backup service: daily at ${hour}:00 ${TZ:-UTC}, keeping ${BACKUP_KEEP_DAYS:-14} days"

while true; do
  now="$(date +%s)"
  next="$(date -d "today ${hour}:00:00" +%s)"
  if [ "$next" -le "$now" ]; then
    next="$(date -d "tomorrow ${hour}:00:00" +%s)"
  fi
  sleep "$((next - now))"
  bash /ops/backup.sh || echo "backup FAILED at $(date -Is)" >&2
done
