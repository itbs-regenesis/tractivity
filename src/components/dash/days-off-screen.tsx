'use client';

import { Trash2 } from 'lucide-react';
import { type FormEvent, useId, useState } from 'react';
import { useConfirm, useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { type BusinessDate, lastDayOf, monthOfDate } from '@/domain/dates';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { UserDto } from '@/lib/api-schemas';
import type { NonWorkingDto } from '@/lib/api-schemas-kpi';
import { formatBusinessDate } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { EmptyLine, Panel } from './panels';
import { LongText, SortableTable } from './sortable-table';

export function DaysOffScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const monthId = useId();
  const { confirm } = useConfirm();
  const { toast } = useToast();
  const [month, setMonth] = useState(monthOfDate(today));
  const [baFilter, setBaFilter] = useState('');
  const from = `${month}-01`;
  const to = lastDayOf(month);

  const bas = useAsync(
    () => api<{ items: UserDto[] }>('GET', '/users', { query: { role: 'BA', limit: 100 } }),
    [],
  );
  const list = useAsync(
    () =>
      api<{ items: NonWorkingDto[] }>('GET', '/non-working', {
        query: { from, to, ...(baFilter && { baId: baFilter }) },
      }),
    [month, baFilter],
  );

  const [picked, setPicked] = useState<string[]>([]);
  const [allDa, setAllDa] = useState(false);
  const [rangeFrom, setRangeFrom] = useState<string>(today);
  const [rangeTo, setRangeTo] = useState<string>(today);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const baList = bas.status === 'ready' ? bas.data.items.filter((b) => b.isActive) : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const range =
      rangeFrom === rangeTo
        ? formatBusinessDate(rangeFrom, 'short')
        : `${formatBusinessDate(rangeFrom, 'short')} sampai ${formatBusinessDate(rangeTo, 'short')}`;
    const ok = await confirm({
      title: t.confirm.daysOff.addTitle,
      body: fill(t.confirm.daysOff.addBody, {
        people: allDa ? baList.length : picked.length,
        range,
      }),
      confirmLabel: t.confirm.daysOff.addConfirm,
    });
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await api<{
        created: number;
        existing: number;
        overridden: number;
        retroactive: boolean;
      }>('POST', '/non-working', {
        body: {
          baIds: allDa ? [] : picked,
          ...(allDa && { allDa: true }),
          from: rangeFrom,
          to: rangeTo,
          reason: reason.trim(),
        },
      });
      const counts = {
        created: result.created,
        existing: result.existing,
        overridden: result.overridden,
      };
      setMessage({
        ok: true,
        text: [
          fill(t.dash.daysOff.created, counts),
          result.overridden > 0 ? fill(t.dash.daysOff.overridden, counts) : '',
        ]
          .filter(Boolean)
          .join(' '),
      });
      list.reload();
    } catch (e) {
      setMessage({ ok: false, text: describeError(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: NonWorkingDto) {
    const ok = await confirm({
      title: t.confirm.daysOff.removeTitle,
      body: fill(t.confirm.daysOff.removeBody, {
        name: row.baName,
        date: formatBusinessDate(row.businessDate, 'short'),
      }),
      confirmLabel: t.confirm.daysOff.removeConfirm,
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api('DELETE', `/non-working/${row.id}`);
      toast({ tone: 'success', title: t.confirm.daysOff.removed });
      list.reload();
    } catch (e) {
      setMessage({ ok: false, text: describeError(e) });
    }
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t.dash.daysOff.title}
        description={t.dash.daysOff.hint}
        note={!isManager ? t.dash.daysOff.viewOnly : null}
      />

      {isManager ? (
        <form onSubmit={submit} className="grid gap-4 rounded-2xl bg-card clay-flat p-4">
          <h2 className="font-semibold">{t.dash.daysOff.add}</h2>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">{t.dash.daysOff.pickBas}</legend>
            <label className="flex min-h-11 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                className="size-5 accent-[var(--primary)]"
                checked={allDa}
                onChange={(e) => setAllDa(e.target.checked)}
              />
              {t.dash.daysOff.everyone}
            </label>
            <p className="text-xs text-muted-foreground">{t.dash.daysOff.everyoneHint}</p>
            {allDa ? null : (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={picked.length === baList.length && baList.length > 0}
                  onChange={(e) => setPicked(e.target.checked ? baList.map((b) => b.id) : [])}
                />
                {t.dash.daysOff.allBas}
              </label>
            )}
            <div className={`grid gap-1 sm:grid-cols-2 lg:grid-cols-3 ${allDa ? 'hidden' : ''}`}>
              {baList.map((b) => (
                <label
                  key={b.id}
                  className="flex min-h-11 items-center gap-2 rounded-md px-2 text-sm hover:bg-accent"
                >
                  <input
                    type="checkbox"
                    checked={picked.includes(b.id)}
                    onChange={(e) =>
                      setPicked(
                        e.target.checked ? [...picked, b.id] : picked.filter((id) => id !== b.id),
                      )
                    }
                  />
                  {b.fullName}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium">
              {t.dash.daysOff.from}
              <DateField value={rangeFrom} onValueChange={setRangeFrom} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              {t.dash.daysOff.to}
              <DateField value={rangeTo} onValueChange={setRangeTo} />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              {t.dash.daysOff.reason}
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t.dash.daysOff.reasonPlaceholder}
                required
                minLength={2}
              />
            </label>
          </div>
          {rangeFrom < today ? (
            <p role="note" className="text-xs text-warning">
              {t.dash.daysOff.retroHint}
            </p>
          ) : null}
          {message ? (
            <p
              role={message.ok ? 'status' : 'alert'}
              className={`rounded-md px-3 py-2 text-sm ${message.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'}`}
            >
              {message.text}
            </p>
          ) : null}
          <Button
            type="submit"
            className="w-fit"
            disabled={busy || (!allDa && picked.length === 0) || reason.trim().length < 2}
          >
            {t.dash.daysOff.save}
          </Button>
        </form>
      ) : null}

      <div className="grid grid-cols-2 gap-3">
        <label htmlFor={monthId} className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.daysOff.month}
          <DateField
            mode="month"
            id={monthId}
            value={month}
            onValueChange={(v) => v && setMonth(v as typeof month)}
          />
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.daysOff.ba}
          <NativeSelect value={baFilter} onChange={(e) => setBaFilter(e.target.value)}>
            <option value="">{t.common.all}</option>
            {baList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.fullName}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>

      <Panel
        title={t.dash.daysOff.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.daysOff.loadFailed}
      >
        {list.status === 'ready' ? (
          <SortableTable<NonWorkingDto>
            caption={t.dash.daysOff.title}
            rows={list.data.items}
            rowKey={(r) => r.id}
            initialSort={{ key: 'date', direction: 'asc' }}
            empty={<EmptyLine title={t.dash.daysOff.empty} />}
            columns={[
              {
                key: 'date',
                header: t.dash.daysOff.date,
                sortValue: (r) => r.businessDate,
                cell: (r) => formatBusinessDate(r.businessDate),
              },
              {
                key: 'ba',
                header: t.dash.daysOff.ba,
                sortValue: (r) => r.baName,
                cell: (r) => r.baName,
              },
              {
                key: 'reason',
                header: t.dash.daysOff.reason,
                kind: 'text',
                cell: (r) => (
                  <LongText
                    text={`${r.reason} ${fill(t.dash.daysOff.markedBy, { name: r.createdByName })}`}
                  />
                ),
              },
              ...(isManager
                ? [
                    {
                      key: 'remove',
                      header: t.common.actions,
                      cell: (r: NonWorkingDto) => (
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`${t.dash.daysOff.remove}: ${r.baName}, ${formatBusinessDate(r.businessDate, 'short')}`}
                          onClick={() => void remove(r)}
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                          {t.dash.daysOff.remove}
                        </Button>
                      ),
                    },
                  ]
                : []),
            ]}
          />
        ) : null}
      </Panel>
    </div>
  );
}
