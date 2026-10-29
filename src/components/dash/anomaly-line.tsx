'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { AnomalyDto } from '@/lib/api-schemas-dash';
import { formatBusinessDate, formatDecimal } from '@/lib/format';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';

const num = (value: unknown): number => (typeof value === 'number' ? value : 0);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The sentence that says what was found, built from the stored details of the flag. */
export function explainAnomaly(a: Pick<AnomalyDto, 'kind' | 'detail'>): string {
  const d = a.detail;
  const text = t.dash.attention.explain;
  switch (a.kind) {
    case 'STOK_BERTAMBAH':
      return fill(text.STOK_BERTAMBAH, { n: list(d.products).length });
    case 'KLAIM_MELEBIHI_SELISIH':
      return fill(text.KLAIM_MELEBIHI_SELISIH, { n: list(d.products).length });
    case 'TRANSAKSI_BERUNTUN':
      return fill(text.TRANSAKSI_BERUNTUN, { count: num(d.count), seconds: num(d.windowSeconds) });
    case 'DI_LUAR_JAM':
      return fill(text.DI_LUAR_JAM, {
        count: num(d.count),
        from: String(d.from ?? ''),
        to: String(d.to ?? ''),
      });
    case 'SINKRON_TERTUNDA':
      return fill(text.SINKRON_TERTUNDA, {
        count: num(d.count),
        minutes: Math.abs(num(d.maxMinutes)),
      });
    case 'BA_OUTLIER':
      return fill(text.BA_OUTLIER, {
        perDay: formatDecimal(num(d.unitsPerDay)),
        sd: formatDecimal(num(d.sdAbove)),
        mean: formatDecimal(num(d.peerMean)),
      });
    case 'HARI_TIDAK_DITUTUP':
      return text.HARI_TIDAK_DITUTUP;
  }
}

export function AnomalyLine({
  anomaly,
  onMark,
  busy,
}: {
  anomaly: AnomalyDto;
  onMark?: (status: 'DILIHAT' | 'ABAIKAN') => void;
  busy?: boolean;
}) {
  const resolved = anomaly.detail.autoResolved === true;
  return (
    <li className="grid gap-1.5 rounded-2xl border border-border bg-card px-3 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{t.dash.attention.kind[anomaly.kind]}</span>
        <Badge variant={anomaly.status === 'BARU' ? 'default' : 'outline'}>
          {t.dash.attention.status[anomaly.status]}
        </Badge>
        {resolved ? <Badge variant="secondary">{t.dash.attention.autoResolved}</Badge> : null}
      </div>
      <p className="text-muted-foreground">{explainAnomaly(anomaly)}</p>
      <p className="text-xs text-muted-foreground">
        {anomaly.baName}
        {anomaly.outletName ? `, ${anomaly.outletName}` : ''},{' '}
        {formatBusinessDate(anomaly.businessDate)}
        {anomaly.seenByName
          ? `, ${fill(t.dash.attention.seenBy, { name: anomaly.seenByName })}`
          : ''}
      </p>
      {onMark && anomaly.status === 'BARU' ? (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => onMark('DILIHAT')}>
            {t.dash.attention.markSeen}
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => onMark('ABAIKAN')}>
            {t.dash.attention.ignore}
          </Button>
        </div>
      ) : null}
    </li>
  );
}
