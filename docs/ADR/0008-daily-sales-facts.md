# ADR 0008: Daily fact tables for the dashboard

Status: accepted (Phase 6)

## Context

The dashboard and analytics answer questions over a month or more of sales. Aggregating the
sale lines on every request is fine at a few thousand rows and not at a million: on the load
dataset (250.000 sales, 1.000.000 lines) a 30 day overview took about 900 ms with separate
queries and 500 to 700 ms even with one grouped pass over the lines. The budget is 400 ms.

## Decision

Two derived tables, `sales_daily_orders` (per date, outlet, BA) and `sales_daily_lines` (per
date, outlet, BA, SKU), hold the sums the screens need. They are maintained by database
triggers, not by application code:

- insert of a completed sale adds to the order facts;
- insert of a line adds to the line facts of its sale (gifts counted apart);
- the status change completed to voided subtracts the sale again.

Because the triggers run in the transaction of the change, the facts cannot lag, and any
direct insert (a test fixture, a future import) is covered. Returns stay in the requests tables:
they are few, and they belong to the date they were approved.

## Consequences

- The overview of 30 days takes under 50 ms on the load dataset; every analytics view is under
  400 ms, the write path under 200 ms (`docs/PERFORMANCE.md`).
- A sale costs two extra upserts. The facts are derived, so they can be rebuilt from the sales
  tables at any time with the backfill statement of migration 0006.
- A test (`analytics.test.ts`, "the daily fact tables") compares the facts with the sales
  tables after inserts and a void, so a change to the sale tables that forgets the triggers is
  caught.
