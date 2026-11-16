#!/usr/bin/env bash
# Makes the Web Push key pair (VAPID, D147) with openssl and puts it in .env when it has none.
#   docker/ops/push-keys.sh            show what would be written
#   docker/ops/push-keys.sh --apply    write VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY into .env
# Then restart the app: docker compose --env-file .env -f docker/compose.yml up -d app
# Changing the pair later makes every device subscribe again; nothing else is lost.
set -euo pipefail
cd "$(dirname "$0")/../.."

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
echo "Written to .env. Restart the app: docker compose --env-file .env -f docker/compose.yml up -d app"
