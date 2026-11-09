#!/usr/bin/env bash
# Runs one k6 scenario in Docker against the app on :3200 and samples the server meanwhile.
#   bash scripts/load/run.sh normal|peak|spike|soak
# The app must run on the "tractivity_load" database with APP_URL=http://host.docker.internal:3200 and
# RUNTIME_STATS=on (see docs/TESTING.md). Results go to docs/reports/load/.
set -u
scenario="${1:-normal}"
mkdir -p docs/reports/load .load
case "$scenario" in
  normal) seconds=290 ;;
  peak) seconds=290 ;;
  spike) seconds=190 ;;
  soak) seconds=$(( ${SOAK_MINUTES:-30} * 60 + 30 )) ;;
  *) echo "scenario?"; exit 2 ;;
esac
bash scripts/load/sample.sh http://127.0.0.1:3200 "$seconds" 5 > "docs/reports/load/stats-$scenario.csv" &
sampler=$!
MSYS_NO_PATHCONV=1 docker run --rm -v "$(pwd -W):/work" -e "SCENARIO=$scenario" \
  -e BASE_URL=http://host.docker.internal:3200 grafana/k6 run \
  --summary-export="/work/docs/reports/load/k6-$scenario.json" /work/scripts/load/k6.js \
  > ".load/k6-$scenario.txt" 2>&1
echo "k6 exit $?" >> ".load/k6-$scenario.txt"
kill "$sampler" 2>/dev/null
