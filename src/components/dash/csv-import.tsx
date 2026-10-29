'use client';

import { Download, Upload } from 'lucide-react';
import { useId, useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { ImportResultDto } from '@/lib/api-schemas';
import { downloadText } from '@/lib/browser-files';
import { credentialsCsv } from '@/lib/handover';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';

const issueText = (code: string): string =>
  (t.dash.master.issue as Record<string, string>)[code] ?? code;

/** CSV import for master data: paste or pick a file, check it without saving, then import. */
export function CsvImportButton({
  endpoint,
  columns,
  title,
  onDone,
}: {
  endpoint: string;
  columns: string;
  title: string;
  onDone: () => void;
}) {
  const fileId = useId();
  const { confirm } = useConfirm();
  const [open, setOpen] = useState(false);
  const [csv, setCsv] = useState('');
  const [result, setResult] = useState<ImportResultDto | null>(null);
  const [dry, setDry] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(dryRun: boolean) {
    if (!dryRun) {
      const kind = endpoint.split('/')[1] as keyof typeof t.confirm.import.kind;
      const ok = await confirm({
        title: fill(t.confirm.import.title, { kind: t.confirm.import.kind[kind] ?? kind }),
        body: fill(t.confirm.import.body, {
          created: result?.created ?? 0,
          updated: result?.updated ?? 0,
        }),
        confirmLabel: t.confirm.import.confirm,
      });
      if (!ok) return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await api<ImportResultDto>('POST', endpoint, { body: { csv, dryRun } });
      setResult(response);
      setDry(dryRun);
      if (!dryRun && response.issues.length === 0) onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setOpen(false);
    setCsv('');
    setResult(null);
    setError(null);
  }

  const clean = result !== null && result.issues.length === 0;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <Upload className="size-4" aria-hidden="true" />
        {t.dash.master.import}
      </Button>
      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {t.dash.master.importHint} {fill(t.dash.master.importColumns, { columns })}
            </DialogDescription>
          </DialogHeader>
          <label htmlFor={fileId} className="grid gap-1.5 text-sm font-medium">
            {t.dash.master.importFile}
            <input
              id={fileId}
              type="file"
              accept=".csv,text/csv"
              className="text-sm"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setCsv(await file.text());
                  setResult(null);
                }
              }}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            {t.dash.master.importText}
            <Textarea
              value={csv}
              onChange={(e) => {
                setCsv(e.target.value);
                setResult(null);
              }}
              rows={8}
              className="font-mono text-xs"
              spellCheck={false}
            />
          </label>
          {error ? (
            <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          ) : null}
          {result && result.issues.length > 0 ? (
            <div
              role="alert"
              className="grid gap-1 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              <p className="font-medium">{t.dash.master.importIssues}</p>
              <ul className="max-h-40 overflow-y-auto">
                {result.issues.slice(0, 50).map((issue) => (
                  <li key={`${issue.line}-${issue.field}-${issue.code}`}>
                    {fill(t.dash.master.issueLine, {
                      line: issue.line,
                      field: issue.field || '-',
                      problem: issueText(issue.code),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {clean ? (
            <p role="status" className="rounded-md bg-success-soft px-3 py-2 text-sm text-success">
              {fill(dry ? t.dash.master.importDry : t.dash.master.importResult, {
                created: result.created,
                updated: result.updated,
              })}
            </p>
          ) : null}
          {result && result.credentials.length > 0 ? (
            <div className="grid gap-1 rounded-md border px-3 py-2 text-sm">
              <p className="font-medium">{t.dash.master.credentials}</p>
              <ul className="num font-mono text-xs">
                {result.credentials.map((c) => (
                  <li key={c.username}>
                    {c.username}: {c.temporaryPassword}
                  </li>
                ))}
              </ul>
              <Button
                variant="outline"
                className="mt-2 justify-self-start"
                onClick={() =>
                  downloadText(t.handover.csvName, credentialsCsv(result.credentials), 'text/csv')
                }
              >
                <Download className="size-4" aria-hidden="true" />
                {t.dash.users.downloadCsv}
              </Button>
            </div>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {t.common.close}
            </Button>
            <Button
              variant="outline"
              disabled={busy || csv.trim() === ''}
              onClick={() => void send(true)}
            >
              {t.dash.master.importCheck}
            </Button>
            <Button
              disabled={busy || csv.trim() === '' || !(clean && dry)}
              onClick={() => void send(false)}
            >
              {t.dash.master.importRun}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
