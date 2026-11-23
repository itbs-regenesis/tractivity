#!/bin/bash
# Health and security check of a running installation. Read only: it changes nothing.
#   bash docker/ops/doctor.sh
# Prints OK, WARN or FAIL per check; exits 1 when something FAILS. Run it after installing, after
# every update, and now and then (it is cheap).
set -uo pipefail

cd "$(dirname "$0")/../.." || exit 1
fails=0
warns=0
ok() { printf '  \033[32mOK\033[0m    %s\n' "$*"; }
warn() { printf '  \033[33mWARN\033[0m  %s\n' "$*"; warns=$((warns + 1)); }
bad() { printf '  \033[31mFAIL\033[0m  %s\n' "$*"; fails=$((fails + 1)); }
env_value() { grep -E "^$1=" .env 2>/dev/null | head -1 | cut -d= -f2-; }

echo "Settings"
if [ ! -f .env ]; then bad ".env not found"; exit 1; fi
perm="$(stat -c %a .env 2>/dev/null || echo '?')"
[ "$perm" = 600 ] && ok ".env is readable by its owner only" || warn ".env permissions are $perm: chmod 600 .env"
grep -Eq '^[A-Z_]+=CHANGE_ME' .env && bad ".env still has CHANGE_ME values" || ok "no placeholder values left"
APP_URL="$(env_value APP_URL)"
PROFILE="$(env_value COMPOSE_PROFILES)"
PROXY="$(env_value TRUSTED_PROXY)"
EXTRA="$(env_value COMPOSE_EXTRA_FILE)"
case "$APP_URL" in https://*) ok "APP_URL is https ($APP_URL)" ;; *) bad "APP_URL must start with https:// (now: $APP_URL)" ;; esac
case "$PROFILE:$PROXY:$EXTRA" in
  tunnel:cloudflare:*|caddy:caddy:*) ok "TRUSTED_PROXY ($PROXY) matches the front door ($PROFILE)" ;;
  :caddy:*traefik*) ok "TRUSTED_PROXY (caddy) matches the shared Traefik front door (it writes X-Forwarded-For)" ;;
  *) warn "TRUSTED_PROXY=$PROXY does not match COMPOSE_PROFILES=$PROFILE: per address sign in locks will not work" ;;
esac
vapid_public="$(env_value VAPID_PUBLIC_KEY)"
vapid_private="$(env_value VAPID_PRIVATE_KEY)"
if [ -z "$vapid_public" ] && [ -z "$vapid_private" ]; then
  warn "push notifications are OFF: no VAPID keys in .env. Fix: bash docker/ops/push-keys.sh --apply, then docker compose --env-file .env -f docker/compose.yml up -d app (docs/runbooks/PUSH_NOTIFICATIONS.md)"
elif [ -z "$vapid_public" ] || [ -z "$vapid_private" ]; then
  bad "push notifications: only one of VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY is set in .env. Both are needed: bash docker/ops/push-keys.sh --apply after removing the stray line"
elif ! echo "$vapid_public" | grep -Eq '^[A-Za-z0-9_-]{87}$' || ! echo "$vapid_private" | grep -Eq '^[A-Za-z0-9_-]{43}$'; then
  bad "push notifications: the VAPID keys in .env have the wrong shape (public 87 characters, private 43, URL safe base64). Make a new pair: bash docker/ops/push-keys.sh --apply"
else
  ok "push notifications: VAPID keys are in .env and have the right shape"
fi
[ "$(env_value NOTIFY_JOB)" = off ] && warn "NOTIFY_JOB=off: the reminders and alerts are not sent (only the test button works)"
[ -n "$(env_value APP_SECRET)" ] && [ "$(env_value APP_SECRET | wc -c)" -ge 33 ] && ok "APP_SECRET is long enough" || bad "APP_SECRET is missing or shorter than 32 characters"

echo "Services"
. docker/ops/lib.sh
COMPOSE=("${compose[@]}")
for service in db app backup; do
  state="$("${COMPOSE[@]}" ps --format '{{.State}}' "$service" 2>/dev/null | head -1)"
  [ "$state" = running ] && ok "$service is running" || bad "$service is not running (${state:-not found}): dc logs $service"
done
case "$PROFILE" in
  tunnel) front=cloudflared ;;
  caddy) front=caddy ;;
  *) front="" ;;
esac
if [ -z "$front" ] && echo "$EXTRA" | grep -q traefik; then
  if docker ps --format '{{.Names}} {{.Ports}}' 2>/dev/null | grep -i traefik | grep -q ':443->'; then ok "shared Traefik is running and holds port 443"; else bad "no Traefik container publishes port 443: the app is not reachable from the internet"; fi
fi
if [ -n "$front" ]; then
  [ "$("${COMPOSE[@]}" ps --format '{{.State}}' "$front" 2>/dev/null | head -1)" = running ] && ok "$front (front door) is running" || bad "$front is not running: dc logs $front"
fi
ready="$(curl -fsS --max-time 8 http://127.0.0.1:3000/api/ready 2>/dev/null || true)"
echo "$ready" | grep -q '"status":"ready"' && ok "app answers ready: $ready" || bad "app is not ready: $ready"
# the app only sees .env after "up -d app" (a plain restart keeps the old values)
if [ -n "$vapid_public" ] && [ -n "$vapid_private" ]; then
  if "${COMPOSE[@]}" exec -T app sh -c 'test -n "$VAPID_PUBLIC_KEY" && test -n "$VAPID_PRIVATE_KEY"' >/dev/null 2>&1; then
    ok "the app container has the VAPID keys"
  else
    bad "the keys are in .env but the app container does not have them. Run: docker compose --env-file .env -f docker/compose.yml up -d app"
  fi
fi

echo "From the internet ($APP_URL)"
headers="$(curl -sS -I --max-time 15 "$APP_URL/login" 2>&1 || true)"
code="$(echo "$headers" | head -1 | awk '{print $2}')"
case "$code" in
  200|301|302|303|307|308) ok "the address answers (HTTP $code)" ;;
  *) bad "the address does not answer properly (${code:-no answer}). DNS, router ports or the tunnel? docs/DEPLOY_CEPAT.md section 9" ;;
esac
echo "$headers" | grep -qi '^strict-transport-security' && ok "HSTS header present" || warn "no HSTS header (expected over https)"
echo "$headers" | grep -qi '^content-security-policy' && ok "Content-Security-Policy present" || warn "no Content-Security-Policy header"
echo "$headers" | grep -qi '^x-powered-by' && warn "X-Powered-By is exposed" || ok "no X-Powered-By header"
host="${APP_URL#https://}"; host="${host%%/*}"
if command -v openssl >/dev/null && [ -n "$host" ]; then
  end="$(echo | timeout 10 openssl s_client -servername "$host" -connect "$host:443" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  if [ -n "$end" ]; then
    days=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
    [ "$days" -ge 14 ] && ok "certificate valid for $days more days" || warn "certificate ends in $days days"
  else
    warn "could not read the certificate of $host (not reachable from this server?)"
  fi
fi

echo "This machine"
if ss -ltn 2>/dev/null | grep -E ':3000\s' | grep -qv '127.0.0.1'; then bad "port 3000 is open to the network (must be 127.0.0.1 only)"; else ok "port 3000 is local only"; fi
# "compose port" prints ":0" and still succeeds for a port that is not published, so read the answer
db_port="$("${COMPOSE[@]}" port db 5432 2>/dev/null || true)"
if [ -n "$db_port" ] && [ "${db_port##*:}" != "0" ]; then bad "the Tractivity database publishes port 5432 on this machine ($db_port): it must stay inside Docker"; else ok "the Tractivity database is not exposed (another PostgreSQL on this machine belongs to another stack)"; fi
if command -v ufw >/dev/null; then
  ufw status 2>/dev/null | grep -q 'Status: active' && ok "firewall (ufw) is active" || warn "firewall (ufw) is not active"
fi
systemctl is-active --quiet fail2ban 2>/dev/null && ok "fail2ban is active" || warn "fail2ban is not active"
timedatectl show -p NTPSynchronized --value 2>/dev/null | grep -q yes && ok "clock is synchronised (sessions and sign in by fingerprint depend on it)" || warn "clock is not synchronised: sudo timedatectl set-ntp true"
use="$(df --output=pcent . | tail -1 | tr -dc 0-9)"
[ "${use:-0}" -lt 85 ] && ok "disk ${use}% used" || warn "disk ${use}% used"

echo "Backups"
latest="$(ls -t backups/*.dump 2>/dev/null | head -1)"
if [ -z "$latest" ]; then
  warn "no backup file yet (the first one is made at ${BACKUP_HOUR:-2}:00, or now: dc exec backup /ops/backup.sh)"
else
  age=$(( ( $(date +%s) - $(stat -c %Y "$latest") ) / 3600 ))
  [ "$age" -le 26 ] && ok "latest backup is $age hours old ($latest)" || warn "latest backup is $age hours old: is the backup service running?"
fi

echo
echo "$fails problem(s), $warns warning(s)"
[ "$fails" = 0 ]
