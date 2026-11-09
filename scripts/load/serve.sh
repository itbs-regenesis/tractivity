#!/usr/bin/env bash
# Starts the production build on :3200 against the "tractivity_load" database, the way the load tests
# expect it (APP_URL matches what the k6 container calls, runtime stats on).
#   bash scripts/load/serve.sh      (RATE_LIMIT_FACTOR=1000 bash scripts/load/serve.sh for the scanners)
for pid in $(netstat -ano 2>/dev/null | grep ":3200 " | grep LISTENING | awk '{print $5}' | sort -u); do
  taskkill //F //PID "$pid" > /dev/null 2>&1
done
PORT=3200 HOSTNAME_BIND=0.0.0.0 APP_URL=http://host.docker.internal:3200 \
  DATABASE_URL=postgres://tractivity_app:tractivity_app_dev@127.0.0.1:5432/tractivity_load \
  APP_SECRET=load-test-secret-not-for-real-use-0123456789abcdef \
  RUNTIME_STATS=on TRUSTED_PROXY=none LOG_LEVEL=warn RATE_LIMIT_FACTOR="${RATE_LIMIT_FACTOR:-1}" \
  node scripts/start-standalone.mjs > .load/server.log 2>&1 &
for _ in $(seq 1 30); do
  curl -s -m 2 http://127.0.0.1:3200/api/ready | grep -q '"ready"' && { echo "server ready"; exit 0; }
  sleep 1
done
echo "server did not become ready"; exit 1
