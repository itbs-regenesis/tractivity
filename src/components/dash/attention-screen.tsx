'use client';

import { useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { ANOMALY_KINDS, ANOMALY_STATUSES } from '@/domain/enums';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { AnomalyDto } from '@/lib/api-schemas-dash';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { AnomalyLine } from './anomaly-line';
import { EmptyLine, Panel } from './panels';

type Page = { items: AnomalyDto[]; nextCursor: string | null };

export function AttentionScreen() {
  const { toast } = useToast();
  const [status, setStatus] = useState<string>('BARU');
  const [kind, setKind] = useState('');
  const [more, setMore] = useState<AnomalyDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const first = useAsync(() => {
    setMore([]);
    setCursor(null);
    return api<Page>('GET', '/anomalies', {
      query: { limit: 30, ...(status && { status }), ...(kind && { kind }) },
    });
  }, [status, kind]);

  const items = first.status === 'ready' ? [...first.data.items, ...more] : [];
  const next =
    cursor ?? (first.status === 'ready' && more.length === 0 ? first.data.nextCursor : null);

  async function loadMore() {
    if (!next) return;
    const page = await api<Page>('GET', '/anomalies', {
      query: { limit: 30, cursor: next, ...(status && { status }), ...(kind && { kind }) },
    });
    setMore((m) => [...m, ...page.items]);
    setCursor(page.nextCursor);
  }

  async function mark(id: string, to: 'DILIHAT' | 'ABAIKAN') {
    setBusyId(id);
    setError(null);
    const previous = items.find((item) => item.id === id)?.status ?? 'BARU';
    try {
      await api('PATCH', `/anomalies/${id}`, { body: { status: to } });
      first.reload();
      // no dialog for a reversible mark: a toast with a way back
      toast({
        tone: 'success',
        title: to === 'ABAIKAN' ? t.confirm.anomaly.ignored : t.confirm.anomaly.seen,
        action: {
          label: t.feedback.undo,
          onClick: () => {
            api('PATCH', `/anomalies/${id}`, { body: { status: previous } })
              .then(() => {
                first.reload();
                toast({ tone: 'info', title: t.confirm.anomaly.undone });
              })
              .catch((e) => setError(describeError(e)));
          },
        },
      });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold tracking-tight">{t.dash.attention.title}</h1>
        <p className="text-sm text-muted-foreground">{t.dash.attention.hint}</p>
      </header>
      <div className="grid grid-cols-2 gap-3">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.attention.filterStatus}
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t.common.all}</option>
            {ANOMALY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.dash.attention.status[s]}
              </option>
            ))}
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.attention.filterKind}
          <NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">{t.common.all}</option>
            {ANOMALY_KINDS.map((k) => (
              <option key={k} value={k}>
                {t.dash.attention.kind[k]}
              </option>
            ))}
          </NativeSelect>
        </label>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Panel
        title={t.dash.attention.title}
        status={first.status}
        onRetry={first.reload}
        errorTitle={t.dash.attention.loadFailed}
      >
        {first.status === 'ready' ? (
          items.length === 0 ? (
            <EmptyLine title={t.dash.attention.empty} hint={t.dash.attention.emptyHint} />
          ) : (
            <div className="grid gap-3">
              <ul className="grid gap-2">
                {items.map((a) => (
                  <AnomalyLine
                    key={a.id}
                    anomaly={a}
                    busy={busyId === a.id}
                    onMark={(to) => void mark(a.id, to)}
                  />
                ))}
              </ul>
              {next ? (
                <Button variant="outline" onClick={() => void loadMore()}>
                  {t.common.loadMore}
                </Button>
              ) : null}
            </div>
          )
        ) : null}
      </Panel>
    </div>
  );
}
