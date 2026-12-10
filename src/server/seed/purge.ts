import type postgres from 'postgres';

export type PurgeSummary = Record<string, number>;

/**
 * Deletes every row marked is_dummy, and what only exists because of those rows (their sessions,
 * audit entries, work days and sales). Real data is never touched: every statement is restricted
 * to dummy ids. It must run as the schema owner (the app role has no DELETE on these tables), and
 * it announces itself to the append only triggers with app.allow_purge for its own transaction.
 */
export async function purgeDummy(
  sql: postgres.Sql,
  options: { dryRun?: boolean } = {},
): Promise<PurgeSummary> {
  const summary: PurgeSummary = {};
  class Rollback extends Error {}
  const count = async (name: string, run: Promise<{ count: number }>) => {
    summary[name] = (await run).count;
  };

  try {
    await sql.begin(async (tx) => {
      await tx`select set_config('app.allow_purge', 'on', true)`;

      await tx`create temporary table dummy_users on commit drop as select id, username from users where is_dummy`;
      await tx`create temporary table dummy_audit_ids on commit drop as
        select id::text as id from users where is_dummy
        union select id::text from regions where is_dummy
        union select id::text from outlets where is_dummy
        union select id::text from kpi_definitions where is_dummy
        union select id::text from targets where is_dummy
        union select id::text from sales where is_dummy
        union select id::text from shifts where is_dummy
        union select id::text from traffic_reports where is_dummy
        union select id::text from stock_visits where is_dummy
        union select id::text from scorecards where is_dummy
        union select id::text from stock_movements where is_dummy
        union select id::text from anomaly_flags where is_dummy
        union select id::text from guardian_reports where is_dummy
        union select id::text from promo_events where is_dummy`;

      // flags computed later for a demo DA (a recompute after the seed) are not marked, but belong to it
      await count(
        'anomaly_flags',
        tx`delete from anomaly_flags where is_dummy or ba_id in (select id from dummy_users)`,
      );
      await tx`delete from reconciliation_results where report_id in (select id from guardian_reports where is_dummy)`;
      await tx`delete from guardian_report_rows where report_id in (select id from guardian_reports where is_dummy)`;
      await count('guardian_reports', tx`delete from guardian_reports where is_dummy`);
      await tx`delete from name_aliases where created_by in (select id from dummy_users)`;
      await tx`delete from import_templates where created_by in (select id from dummy_users)`;

      // work done by a demo account counts as demo data even when a row was not marked (a sale
      // typed in by hand while trying the app out)
      await tx`create temporary table dummy_shifts on commit drop as
        select id from shifts where is_dummy or ba_id in (select id from dummy_users)`;
      await tx`create temporary table dummy_sales on commit drop as
        select id from sales where is_dummy or ba_id in (select id from dummy_users)
          or shift_id in (select id from dummy_shifts)`;
      await tx`delete from sale_customers where sale_id in (select id from dummy_sales)`;
      await tx`delete from sale_items where sale_id in (select id from dummy_sales)`;
      // a corrected sale points at its original, so the replacements go first
      await tx`delete from sales where id in (select id from dummy_sales) and corrected_from is not null`;
      await count('sales', tx`delete from sales where id in (select id from dummy_sales)`);
      await tx`delete from stock_counts where shift_id in (select id from dummy_shifts)`;
      await count(
        'traffic_reports',
        tx`delete from traffic_reports where is_dummy or shift_id in (select id from dummy_shifts)`,
      );
      await tx`create temporary table dummy_scorecards on commit drop as
        select id from scorecards
        where is_dummy or visited_by in (select id from dummy_users)
          or outlet_id in (select id from outlets where is_dummy)`;
      await tx`delete from scorecard_photos where scorecard_id in (select id from dummy_scorecards)`;
      await count(
        'scorecards',
        tx`delete from scorecards where id in (select id from dummy_scorecards)`,
      );
      await tx`delete from store_class_overrides
        where set_by in (select id from dummy_users) or cleared_by in (select id from dummy_users)
          or outlet_id in (select id from outlets where is_dummy)`;
      await tx`delete from store_variable_values
        where set_by in (select id from dummy_users) or outlet_id in (select id from outlets where is_dummy)`;
      await count(
        'stock_movements',
        tx`delete from stock_movements
          where is_dummy or recorded_by in (select id from dummy_users)
            or to_outlet_id in (select id from outlets where is_dummy)`,
      );
      await tx`delete from stock_visit_items where visit_id in
        (select id from stock_visits where is_dummy or visited_by in (select id from dummy_users))`;
      await count(
        'stock_visits',
        tx`delete from stock_visits where is_dummy or visited_by in (select id from dummy_users)`,
      );
      await count('shifts', tx`delete from shifts where id in (select id from dummy_shifts)`);
      await count('non_working_days', tx`delete from non_working_days where is_dummy`);
      await count('targets', tx`delete from targets where is_dummy`);
      await count('kpi_definitions', tx`delete from kpi_definitions where is_dummy`);

      await tx`update app_settings set updated_by = null where updated_by in (select id from dummy_users)`;
      await tx`delete from audit_log where actor_user_id in (select id from dummy_users)
        or entity_id in (select id from dummy_audit_ids)`;
      await tx`delete from login_attempts where username in (select username from dummy_users)`;
      await tx`delete from recovery_codes where user_id in (select id from dummy_users)`;
      await tx`delete from trusted_devices where user_id in (select id from dummy_users)`;
      await tx`delete from push_subscriptions where user_id in (select id from dummy_users)`;
      await tx`delete from notification_prefs where user_id in (select id from dummy_users)`;
      await tx`delete from notification_log where user_id in (select id from dummy_users)`;
      await tx`delete from passkeys where user_id in (select id from dummy_users)`;
      await tx`delete from webauthn_challenges where user_id in (select id from dummy_users)`;
      await tx`delete from sessions where user_id in (select id from dummy_users)`;
      // events a demo account recorded, and the demo stores of any other event (D173)
      await tx`create temporary table dummy_events on commit drop as
        select id from promo_events where is_dummy or created_by in (select id from dummy_users)`;
      await tx`delete from promo_event_discounts where event_id in (select id from dummy_events)`;
      await tx`delete from promo_event_outlets
        where event_id in (select id from dummy_events)
          or outlet_id in (select id from outlets where is_dummy)`;
      await count('events', tx`delete from promo_events where id in (select id from dummy_events)`);
      await tx`update promo_events set deleted_by = null
        where deleted_by in (select id from dummy_users)`;
      // the stores of a demo DA, and any assignment to a demo store; a real assignment made by a demo
      // account keeps the store and forgets who made it (D167)
      await tx`delete from ba_outlets
        where ba_id in (select id from dummy_users) or outlet_id in (select id from outlets where is_dummy)`;
      await tx`update ba_outlets set created_by = null where created_by in (select id from dummy_users)`;
      await tx`delete from ba_regions where ba_id in (select id from dummy_users)`;
      await count('users', tx`delete from users where is_dummy`);
      await count('outlets', tx`delete from outlets where is_dummy`);
      await count('regions', tx`delete from regions where is_dummy`);

      if (options.dryRun) throw new Rollback();
    });
  } catch (error) {
    if (!(error instanceof Rollback)) throw error;
  }
  return summary;
}
