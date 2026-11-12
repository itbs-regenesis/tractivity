#!/bin/bash
# Shared by the ops scripts. Source it after changing into the repository root:
#   cd "$(dirname "$0")/../.."; . docker/ops/lib.sh
# It builds the docker compose command in the array "compose" and adds the file named by
# COMPOSE_EXTRA_FILE in .env (for example docker/compose.traefik.yml, to share the Traefik that
# already runs on the server).
ENV_FILE="${ENV_FILE:-.env}"
compose=(docker compose --env-file "$ENV_FILE" -f docker/compose.yml)
extra_file="$(grep -E '^COMPOSE_EXTRA_FILE=' "$ENV_FILE" 2>/dev/null | head -1 | cut -d= -f2- || true)"
if [ -n "${extra_file:-}" ]; then
  compose+=(-f "$extra_file")
fi
