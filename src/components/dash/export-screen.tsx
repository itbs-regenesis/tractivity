'use client';

import { Download, ShieldAlert } from 'lucide-react';
import { useId, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import type { BusinessDate } from '@/domain/dates';
import { MANAGER_ONLY_EXPORT_KINDS } from '@/domain/export-access';
import { apiDownload } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import { idExport } from '@/lib/i18n/id-export';

const p = idExport.page;

type Kind = keyof typeof p.kinds;

const DAILY: Kind[] = [
  'log-penjualan',
  'pelanggan',
  'data-traffic',
  'stok-toko',
  'hari-kerja',
  'stok-harian',
  'ranking-ba',
  'ranking-outlet',
  'ranking-region',
  'ranking-produk',
  'log-audit',
  'scorecard',
  'pemindahan-stok',
  'nominal-penjualan',
  'capaian-da',
  'event-promo',
  'event-diskon',
];
const MASTER: Kind[] = [
  'stok-realtime',
  'klasifikasi',
  'pengguna',
  'wilayah-outlet',
  'produk',
  'kpi',
  'target',
];
const PERSONAL = new Set<Kind>(['pelanggan', 'log-penjualan']);
const MANAGER_ONLY_KINDS = new Set<string>(MANAGER_ONLY_EXPORT_KINDS);

/** The first day of the month of a business date, so the default period is "this month". */
const monthStart = (date: BusinessDate): string => `${date.slice(0, 8)}01`;

/**
 * Where the Manager takes everything out of Tractivity: one Excel file with every dataset, or one
 * dataset at a time as Excel or CSV. The period applies to the daily data; accounts, master data,
 * KPIs and targets always come in full. Every download is written to the audit log.
 */
export function ExportScreen({ today, isManager }: { today: BusinessDate; isManager: boolean }) {
  const fromId = useId();
  const toId = useId();
  const [from, setFrom] = useState<string>(monthStart(today));
  const [to, setTo] = useState<string>(today);
  const [busy, setBusy] = useState<string | null>(null);
  const { toast } = useToast();
  const invalid = from > to;
  // the server refuses the rest; the page only hides what this person could not download
  const allowed = (kind: Kind) => isManager || !MANAGER_ONLY_KINDS.has(kind);

  async function download(key: string, path: string, format?: 'csv' | 'xlsx') {
    if (busy || invalid) return;
    setBusy(key);
    try {
      await apiDownload(path, { from, to, ...(format ? { format } : {}) });
      toast({ title: p.downloaded, tone: 'success' });
    } catch (e) {
      toast({ title: describeError(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  }

  const card = (kind: Kind) => {
    const info = p.kinds[kind];
    return (
      <li
        key={kind}
        className="grid gap-3 rounded-2xl bg-card p-4 clay-flat sm:grid-cols-[1fr_auto] sm:items-center"
      >
        <div className="grid gap-0.5">
          <p className="flex flex-wrap items-center gap-2 font-semibold">
            {info.title}
            {isManager && PERSONAL.has(kind) ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-0.5 text-xs font-medium text-warning">
                <ShieldAlert className="size-3" aria-hidden="true" />
                {p.personal}
              </span>
            ) : null}
          </p>
          <p className="text-sm text-muted-foreground">{info.body}</p>
        </div>
        <div className="flex gap-2">
          {(['xlsx', 'csv'] as const).map((format) => (
            <Button
              key={format}
              size="sm"
              variant="outline"
              disabled={busy !== null || invalid}
              onClick={() => download(`${kind}:${format}`, `/exports/${kind}`, format)}
              aria-label={`${info.title}: ${p[format]}`}
            >
              {busy === `${kind}:${format}` ? p.downloading : p[format]}
            </Button>
          ))}
        </div>
      </li>
    );
  };

  return (
    <div className="grid gap-6">
      <PageHeader title={p.title} description={isManager ? p.hint : `${p.hint} ${p.spvScope}`} />

      <section
        className="grid gap-4 rounded-[var(--radius-card)] bg-card p-5 clay"
        aria-label={p.period}
      >
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <label htmlFor={fromId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {p.from}
            <DateField value={from} onValueChange={setFrom} />
          </label>
          <label htmlFor={toId} className="grid gap-1 text-xs font-medium text-muted-foreground">
            {p.to}
            <DateField value={to} onValueChange={setTo} />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">{p.periodNote}</p>
        <div className="grid gap-2 border-t pt-4 sm:grid-cols-[1fr_auto] sm:items-center">
          <div className="grid gap-0.5">
            <h2 className="text-base font-semibold">{p.all}</h2>
            <p className="text-sm text-muted-foreground">{isManager ? p.allHint : p.allHintSpv}</p>
          </div>
          <Button
            size="lg"
            disabled={busy !== null || invalid}
            onClick={() => download('all', '/exports/all')}
          >
            <Download className="size-5" aria-hidden="true" />
            {busy === 'all' ? p.downloading : p.allCta}
          </Button>
        </div>
      </section>

      <section className="grid gap-3" aria-label={p.daily}>
        <h2 className="text-base font-semibold">{p.daily}</h2>
        <ul className="grid gap-3 rise-list">{DAILY.filter(allowed).map(card)}</ul>
      </section>
      <section className="grid gap-3" aria-label={p.master}>
        <h2 className="text-base font-semibold">{p.master}</h2>
        <ul className="grid gap-3 rise-list">{MASTER.filter(allowed).map(card)}</ul>
      </section>
      <p className="text-xs text-muted-foreground">
        {isManager ? `${p.personalHint} ` : `${p.spvHint} `}
        {p.privacy}
      </p>
    </div>
  );
}
