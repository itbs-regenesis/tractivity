-- Query plans of the heaviest dashboard and export queries on a year of data (pnpm load:prepare).
--   docker exec -i tractivity-dev-db-1 psql -U postgres -d tractivity_load -f - < scripts/load/explain.sql
-- Written by hand to match what src/server/services/analytics.ts, sales.ts and exports.ts ask.
\set ON_ERROR_STOP on
\pset pager off
\timing off

\echo '=== 1. ranking of BAs over a year (units, transactions, active days)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT s.ba_id, sum(i.qty) AS units, count(DISTINCT s.id) AS transactions,
       count(DISTINCT s.business_date) AS active_days
FROM sales s JOIN sale_items i ON i.sale_id = s.id
WHERE s.voided_at IS NULL AND s.business_date BETWEEN current_date - 364 AND current_date
GROUP BY s.ba_id;

\echo '=== 2. ranking of products over a year'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT i.product_id, sum(i.qty) AS units
FROM sales s JOIN sale_items i ON i.sale_id = s.id
WHERE s.voided_at IS NULL AND s.business_date BETWEEN current_date - 364 AND current_date
GROUP BY i.product_id ORDER BY units DESC LIMIT 50;

\echo '=== 3. the staff sales list: newest 101 sales of a month'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT s.* FROM sales s
WHERE s.business_date BETWEEN current_date - 29 AND current_date
ORDER BY s.server_time DESC, s.id DESC LIMIT 101;

\echo '=== 4. the sales log for a download: every item of a year in one query'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT s.business_date, s.server_time, u.full_name, o.name, p.name, i.qty, s.voided_at, s.void_reason
FROM sale_items i
JOIN sales s ON s.id = i.sale_id
JOIN users u ON u.id = s.ba_id
JOIN outlets o ON o.id = s.outlet_id
JOIN products p ON p.id = i.product_id
WHERE s.business_date BETWEEN current_date - 364 AND current_date
ORDER BY s.server_time DESC, s.id DESC, p.sort_order;

\echo '=== 5. one BA: the sales of today and the history list'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT s.id, s.server_time FROM sales s
WHERE s.ba_id = (SELECT id FROM users WHERE username = 'ba01')
ORDER BY s.business_date DESC, s.server_time DESC LIMIT 100;

\echo '=== 6. open work days of earlier days (the "not closed" check)'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT * FROM shifts
WHERE ba_id = (SELECT id FROM users WHERE username = 'ba01') AND status = 'OPEN' AND business_date < current_date
ORDER BY business_date DESC LIMIT 1;

\echo '=== 7. the live panel: sales of today with the BA and outlet'
EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, SUMMARY ON)
SELECT s.id, s.ba_id, s.outlet_id, s.server_time
FROM sales s WHERE s.business_date = current_date AND s.voided_at IS NULL
ORDER BY s.server_time DESC LIMIT 20;
