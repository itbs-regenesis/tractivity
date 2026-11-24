#!/bin/bash
# Tractivity installer for an Ubuntu or Debian server: one command from an empty server to a running
# application behind HTTPS. Safe to run again (it never replaces an existing .env or a database).
#
#   sudo bash docker/ops/install.sh                       (asks the few questions it needs)
#   sudo bash docker/ops/install.sh --domain tractivity.regenesis.co.id --mode caddy
#   sudo bash docker/ops/install.sh --mode tunnel --tunnel-token eyJ...
#
# Options:
#   --domain NAME        public host name (default tractivity.regenesis.co.id)
#   --mode caddy|tunnel  caddy: HTTPS on this machine (ports 80 and 443 reachable from the internet)
#                        tunnel: Cloudflare Tunnel (no open port, needs the domain on Cloudflare)
#   --tunnel-token TEXT  the token of the Cloudflare tunnel (mode tunnel)
#   --ssh-from CIDR      allow SSH only from this network, for example the OpenVPN subnet 10.8.0.0/24
#   --pilot-xlsx FILE    load the real pilot data from this Excel file right after the start
#   --skip-os            do not touch the operating system (firewall, updates, time); Docker must exist
#   --yes                do not ask for confirmation
# What it does: updates the system, sets the clock (NTP, Asia/Jakarta), installs Docker, turns on the
# firewall (SSH only, plus 80 and 443 for caddy), fail2ban and automatic security updates, writes
# .env with fresh random secrets, builds and starts the stack, waits until the app is ready, and
# runs the health check (docker/ops/doctor.sh). Docs: docs/DEPLOY_CEPAT.md.
set -euo pipefail

cd "$(dirname "$0")/../.."
ROOT="$(pwd)"

DOMAIN="tractivity.regenesis.co.id"
MODE=""
TOKEN=""
SSH_FROM=""
PILOT=""
SKIP_OS=0
YES=0

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="$2"; shift 2 ;;
    --mode) MODE="$2"; shift 2 ;;
    --tunnel-token) TOKEN="$2"; shift 2 ;;
    --ssh-from) SSH_FROM="$2"; shift 2 ;;
    --pilot-xlsx) PILOT="$2"; shift 2 ;;
    --skip-os) SKIP_OS=1; shift ;;
    --yes) YES=1; shift ;;
    -h|--help) sed -n 2,26p "$0"; exit 0 ;;
    *) echo "unknown option: $1" >&2; exit 2 ;;
  esac
done

say() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
fail() { printf '\033[31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }
ask() { # ask "question" default -> answer
  local answer
  if [ "$YES" = 1 ] || [ ! -t 0 ]; then echo "$2"; return; fi
  read -r -p "$1 [$2]: " answer
  echo "${answer:-$2}"
}

[ -f docker/compose.yml ] || fail "run this from the Tractivity folder (docker/compose.yml not found)"
[ "$(id -u)" = 0 ] || fail "run with sudo: sudo bash docker/ops/install.sh"
command -v apt-get >/dev/null || fail "this installer is for Ubuntu or Debian (apt-get not found)"
OWNER="${SUDO_USER:-root}"

# ---- questions -------------------------------------------------------------------------------
if [ -z "$MODE" ]; then
  echo "How will people reach the app?"
  echo "  caddy   HTTPS on this server. Needs ports 80 and 443 forwarded on the router and a DNS record"
  echo "          (type A) for $DOMAIN pointing to the public IP of the office."
  echo "  tunnel  Cloudflare Tunnel. No open ports, works behind CGNAT. Needs the domain on Cloudflare."
  MODE="$(ask 'Mode (caddy or tunnel)' caddy)"
fi
case "$MODE" in caddy|tunnel) ;; *) fail "mode must be caddy or tunnel" ;; esac
DOMAIN="$(ask 'Public host name' "$DOMAIN")"
echo "$DOMAIN" | grep -Eq '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$' || fail "that does not look like a host name: $DOMAIN"
if [ "$MODE" = tunnel ] && [ -z "$TOKEN" ] && [ ! -f .env ]; then
  TOKEN="$(ask 'Cloudflare tunnel token (starts with eyJ)' '')"
  [ -n "$TOKEN" ] || fail "mode tunnel needs --tunnel-token"
fi

# ---- 1. operating system ---------------------------------------------------------------------
if [ "$SKIP_OS" = 0 ]; then
  say "1/6 System: updates, clock, firewall, protection against password guessing"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -y
  apt-get upgrade -y
  apt-get install -y ca-certificates curl gnupg git openssl ufw fail2ban unattended-upgrades

  timedatectl set-timezone Asia/Jakarta || true
  # Sessions and sign in by fingerprint depend on the clock: keep it synchronised
  timedatectl set-ntp true || true

  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOT

  ufw default deny incoming
  ufw default allow outgoing
  if [ -n "$SSH_FROM" ]; then
    ufw allow from "$SSH_FROM" to any port 22 proto tcp comment 'ssh from the vpn only'
  else
    ufw allow OpenSSH
  fi
  if [ "$MODE" = caddy ]; then
    ufw allow 80/tcp
    ufw allow 443/tcp
    ufw allow 443/udp
  fi
  ufw --force enable
  systemctl enable --now fail2ban
else
  say "1/6 System: skipped (--skip-os)"
fi

# ---- 2. Docker -------------------------------------------------------------------------------
say "2/6 Docker"
if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  [ "$SKIP_OS" = 0 ] || fail "Docker with the compose plugin is not installed"
  . /etc/os-release
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${UBUNTU_CODENAME:-$VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -y
  apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker
docker --version
docker compose version

# ---- 3. .env ---------------------------------------------------------------------------------
say "3/6 Settings (.env)"
random() { openssl rand -base64 64 | tr -dc 'A-Za-z0-9' | cut -c1-40; }
setenv() { # setenv KEY VALUE: replaces the line KEY=... (values here never contain | or &)
  if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi
}
if [ -f .env ]; then
  echo ".env exists: it is kept as it is (nothing is regenerated)."
else
  cp .env.production.example .env
  chmod 600 .env
  setenv APP_SECRET "$(random)"
  setenv APP_DB_PASSWORD "$(random)"
  # Web Push key pair (D147), made with openssl so no Node is needed on the server
  vapid_pem="$(openssl ecparam -name prime256v1 -genkey -noout)"
  vapid_private="$(echo "$vapid_pem" | openssl ec -outform DER 2>/dev/null | tail -c +8 | head -c 32 | base64 -w0 | tr '+/' '-_' | tr -d '=')"
  vapid_public="$(echo "$vapid_pem" | openssl ec -pubout -outform DER 2>/dev/null | tail -c 65 | base64 -w0 | tr '+/' '-_' | tr -d '=')"
  setenv VAPID_PRIVATE_KEY "$vapid_private"
  setenv VAPID_PUBLIC_KEY "$vapid_public"
  setenv MIGRATOR_DB_PASSWORD "$(random)"
  setenv POSTGRES_PASSWORD "$(random)"
  setenv APP_URL "https://$DOMAIN"
  setenv DOMAIN "$DOMAIN"
  if [ "$MODE" = tunnel ]; then
    setenv COMPOSE_PROFILES tunnel
    setenv TRUSTED_PROXY cloudflare
    setenv TUNNEL_TOKEN "$TOKEN"
  else
    setenv COMPOSE_PROFILES caddy
    setenv TRUSTED_PROXY caddy
  fi
  echo ".env written with new random secrets. KEEP A COPY OF IT OUTSIDE THIS SERVER:"
echo "APP_SECRET and the database passwords cannot be recovered without it."
fi
chmod 600 .env
if grep -Eq '^[A-Z_]+=CHANGE_ME' .env; then fail ".env still has CHANGE_ME values: edit it (nano .env) and run this again"; fi
mkdir -p backups secrets
chmod 700 secrets
[ "$OWNER" = root ] || chown -R "$OWNER": backups secrets .env 2>/dev/null || true

# Where the visitors come from, for caddy: does the name already point here?
if [ "$MODE" = caddy ]; then
  PUBLIC_IP="$(curl -fsS --max-time 8 https://ifconfig.me 2>/dev/null || true)"
  DNS_IP="$(getent hosts "$DOMAIN" | awk '{print $1; exit}' || true)"
  if [ -z "$DNS_IP" ]; then
    echo "WARNING: $DOMAIN does not resolve yet. Create the DNS record (type A) to ${PUBLIC_IP:-the public IP}."
  elif [ -n "$PUBLIC_IP" ] && [ "$DNS_IP" != "$PUBLIC_IP" ]; then
    echo "WARNING: $DOMAIN points to $DNS_IP but this network's public IP is $PUBLIC_IP."
    echo "         Behind CGNAT or a different network the certificate will not be issued. See docs/DEPLOY_CEPAT.md."
  else
    echo "DNS ok: $DOMAIN -> $DNS_IP"
  fi
fi

# ---- 4. build and start ----------------------------------------------------------------------
say "4/6 Build and start (the first time takes several minutes)"
COMPOSE=(docker compose --env-file .env -f docker/compose.yml)
"${COMPOSE[@]}" up -d --build

say "5/6 Waiting for the app to be ready"
ready=0
for _ in $(seq 1 100); do
  if [ "$("${COMPOSE[@]}" ps --format '{{.Health}}' app 2>/dev/null || true)" = healthy ]; then ready=1; break; fi
  sleep 3
done
[ "$ready" = 1 ] || { "${COMPOSE[@]}" logs --tail 40 app migrate || true; fail "the app did not become ready: see the log above"; }
curl -fsS http://127.0.0.1:3000/api/ready; echo

# a short command for later: dc ps, dc logs -f app ...
cat > /usr/local/bin/dc <<EOT
#!/bin/bash
cd "$ROOT" && exec docker compose --env-file .env -f docker/compose.yml "\$@"
EOT
chmod +x /usr/local/bin/dc

# ---- 5. real data (optional) -----------------------------------------------------------------
if [ -n "$PILOT" ]; then
  say "Real pilot data from $PILOT"
  [ -f "$PILOT" ] || fail "file not found: $PILOT"
  RUN=("${COMPOSE[@]}" run --rm -v "$(realpath "$PILOT"):/tmp/toko.xlsx:ro" -v "$ROOT/secrets:/tmp/secrets" tools node_modules/.bin/tsx scripts/pilot-init.ts --master /tmp/toko.xlsx)
  "${RUN[@]}"
  "${RUN[@]}" --apply --credentials-out /tmp/secrets/akun-pilot.csv
  chown "$OWNER": secrets/akun-pilot.csv 2>/dev/null || true
  chmod 600 secrets/akun-pilot.csv 2>/dev/null || true
  echo "Temporary passwords: $ROOT/secrets/akun-pilot.csv. Hand them out, then delete the file and the Excel file."
fi

# ---- 6. check --------------------------------------------------------------------------------
say "6/6 Health check"
bash docker/ops/doctor.sh || true

cat <<EOT

Done. Open https://$DOMAIN in a browser.
Next steps (docs/DEPLOY_CEPAT.md):
  - no accounts yet?   sudo dc run --rm tools node_modules/.bin/tsx scripts/pilot-init.ts ... (section 5) or create the Manager (section 6)
  - copy .env to a safe place outside this server
  - run the restore test once:  bash docker/ops/restore-test.sh backups/<latest file>
  - later: bash docker/ops/doctor.sh (check), bash docker/ops/update.sh (update)
EOT
