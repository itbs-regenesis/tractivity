#!/usr/bin/env bash
# Samples the server's memory, event loop delay and the number of database connections every few
# seconds while a load test runs, as CSV on stdout.
#   bash scripts/load/sample.sh http://127.0.0.1:3200 270 5 > .load/stats.csv
base="${1:-http://127.0.0.1:3200}"; seconds="${2:-300}"; every="${3:-5}"
echo "second,rssMb,heapUsedMb,eventLoopMeanMs,eventLoopP99Ms,eventLoopMaxMs,dbConnections"
for ((t = 0; t <= seconds; t += every)); do
  health=$(curl -s -m 3 "$base/api/health")
  conns=$(docker exec tractivity-dev-db-1 psql -U postgres -d tractivity_load -tA -c "select count(*) from pg_stat_activity where datname='tractivity_load' and usename='tractivity_app'" 2>/dev/null)
  node -e '
    const h = JSON.parse(process.argv[1] || "{}").runtime || {};
    console.log([process.argv[2], h.rssMb, h.heapUsedMb, h.eventLoopMeanMs, h.eventLoopP99Ms, h.eventLoopMaxMs, process.argv[3]].join(","));
  ' "$health" "$t" "${conns:-}"
  sleep "$every"
done
