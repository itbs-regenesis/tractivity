#!/usr/bin/env bash
# Makes the Web Push key pair (VAPID, D147) with openssl and puts it in .env when it has none.
#   docker/ops/push-keys.sh            show what would be written
#   docker/ops/push-keys.sh --apply    write VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY into .env
#   docker/ops/push-keys.sh --check    only say whether .env has a pair of the right shape
# Then recreate the app: docker compose --env-file .env -f docker/compose.yml up -d app
# (a plain restart does not read .env again). Details: docs/runbooks/PUSH_NOTIFICATIONS.md
# Changing the pair later makes every device subscribe again; nothing else is lost.
set -euo pipefail
cd "$(dirname "$0")/../.."

if [ "${1:-}" = "--check" ]; then
  [ -f .env ] || { echo ".env not found (run this in the project folder)"; exit 1; }
  pub="$(grep -E '^VAPID_PUBLIC_KEY=' .env | head -1 | cut -d= -f2-)"
  priv="$(grep -E '^VAPID_PRIVATE_KEY=' .env | head -1 | cut -d= -f2-)"
  if [ -z "$pub" ] && [ -z "$priv" ]; then echo "No VAPID keys in .env: notifications are OFF. Run with --apply."; exit 2; fi
  if echo "$pub" | grep -Eq '^[A-Za-z0-9_-]{87}$' && echo "$priv" | grep -Eq '^[A-Za-z0-9_-]{43}$'; then
    echo "Both VAPID keys are in .env and have the right shape."; exit 0
  fi
  echo "The VAPID keys in .env are incomplete or have the wrong shape. Make a new pair: remove both lines, then --apply."; exit 1
fi

pem="$(openssl ecparam -name prime256v1 -genkey -noout)"
private="$(echo "$pem" | openssl ec -outform DER 2>/dev/null | tail -c +8 | head -c 32 | base64 -w0 | tr '+/' '-_' | tr -d '=')"
public="$(echo "$pem" | openssl ec -pubout -outform DER 2>/dev/null | tail -c 65 | base64 -w0 | tr '+/' '-_' | tr -d '=')"

if [ "${1:-}" != "--apply" ]; then
  echo "VAPID_PUBLIC_KEY=$public"
  echo "VAPID_PRIVATE_KEY=<hidden, written with --apply>"
  echo "Run again with --apply to write them into .env."
  exit 0
fi

[ -f .env ] || { echo ".env not found (run this in the project folder)"; exit 1; }
if grep -Eq '^VAPID_PRIVATE_KEY=.+' .env; then
  echo ".env already has a VAPID key pair: not changed."
  exit 0
fi
set_env() {
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
set_env VAPID_PUBLIC_KEY "$public"
set_env VAPID_PRIVATE_KEY "$private"
echo "Written to .env. Recreate the app so it reads them: docker compose --env-file .env -f docker/compose.yml up -d app"
