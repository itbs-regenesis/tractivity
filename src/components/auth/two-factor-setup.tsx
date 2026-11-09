'use client';

import { Check, Copy, Download, Printer } from 'lucide-react';
import { useRouter } from 'next/navigation';
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { ErrorState } from '@/components/states/error-state';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { TotpSetupDto } from '@/lib/api-schemas';
import { copyText, downloadText } from '@/lib/browser-files';
import { fill } from '@/lib/i18n/fill';
import { id as t } from '@/lib/i18n/id';
import { QrCode } from './qr-code';

/**
 * The recovery codes, to keep. They can be copied, saved as a file or printed, and the button that
 * ends the step stays off until the person says they have kept them (they are never shown again).
 */
export function RecoveryCodes({
  codes,
  username,
  onDone,
  doneLabel = t.twoFactor.finish,
}: {
  codes: string[];
  username: string;
  onDone: () => void;
  doneLabel?: string;
}) {
  const { toast } = useToast();
  const checkId = useId();
  const [saved, setSaved] = useState(false);
  const text = [
    fill(t.twoFactor.fileTitle, { app: t.app.name }),
    fill(t.twoFactor.fileAccount, { username }),
    '',
    ...codes,
    '',
    t.twoFactor.fileNote,
  ].join('\n');

  return (
    <div className="grid gap-4">
      <div className="grid gap-2 print:hidden">
        <h2 className="text-base font-semibold">{t.twoFactor.saveTitle}</h2>
        <p className="text-xs leading-relaxed text-muted-foreground">{t.twoFactor.saveBody}</p>
      </div>
      <div className="print-area grid gap-2">
        <p className="hidden font-semibold print:block">
          {fill(t.twoFactor.fileTitle, { app: t.app.name })} ({username})
        </p>
        <ul
          aria-label={t.twoFactor.recoveryTitle}
          className="num grid grid-cols-2 gap-2 rounded-2xl bg-card clay-flat p-4 font-mono text-base"
        >
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <p className="hidden text-sm print:block">{t.twoFactor.fileNote}</p>
      </div>
      <div className="grid grid-cols-3 gap-2 print:hidden">
        <Button
          type="button"
          variant="outline"
          onClick={async () => {
            const ok = await copyText(text);
            if (ok) toast({ title: t.twoFactor.codesCopied, tone: 'success' });
          }}
        >
          <Copy className="size-4" aria-hidden="true" />
          {t.twoFactor.copyCodes}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() =>
            downloadText(
              fill(t.twoFactor.fileName, { username }),
              `${text.replace(/\n/g, '\r\n')}\r\n`,
            )
          }
        >
          <Download className="size-4" aria-hidden="true" />
          {t.twoFactor.downloadCodes}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            // only the codes are printed, not the rest of the page (globals.css, printing-codes)
            document.body.classList.add('printing-codes');
            window.addEventListener(
              'afterprint',
              () => document.body.classList.remove('printing-codes'),
              { once: true },
            );
            window.print();
          }}
        >
          <Printer className="size-4" aria-hidden="true" />
          {t.twoFactor.printCodes}
        </Button>
      </div>
      <label
        htmlFor={checkId}
        className="flex min-h-12 items-center gap-3 rounded-2xl px-1 text-sm print:hidden"
      >
        <input
          id={checkId}
          type="checkbox"
          className="shrink-0"
          checked={saved}
          onChange={(event) => setSaved(event.target.checked)}
        />
        {t.twoFactor.savedCheck}
      </label>
      <Button size="lg" onClick={onDone} disabled={!saved} className="print:hidden">
        {doneLabel}
      </Button>
    </div>
  );
}

type Step = 'install' | 'scan' | 'verify' | 'save';
const STEPS: Step[] = ['install', 'scan', 'verify', 'save'];

function StepIndicator({ step }: { step: Step }) {
  const index = STEPS.indexOf(step);
  return (
    <div className="grid gap-2">
      <ol aria-label={t.twoFactor.stepsLabel} className="flex items-center gap-2">
        {STEPS.map((name, i) => {
          const done = i < index;
          const current = i === index;
          return (
            <li
              key={name}
              aria-current={current ? 'step' : undefined}
              className={`flex h-9 min-w-9 items-center justify-center rounded-full px-2 text-sm font-semibold ${
                current
                  ? 'bg-primary text-primary-foreground'
                  : done
                    ? 'bg-success-soft text-success'
                    : 'bg-muted text-muted-foreground'
              }`}
            >
              {done ? <Check className="size-4" aria-hidden="true" /> : i + 1}
              <span className="sr-only">
                {t.twoFactor.steps[name]}
                {done ? ` (${t.common.done})` : ''}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-xs text-muted-foreground">
        {fill(t.twoFactor.stepOf, { n: index + 1, total: STEPS.length })} ·{' '}
        {t.twoFactor.steps[step]}
      </p>
    </div>
  );
}

/** Enrolment for Manager and SPV in four steps: install, scan, enter the first code, keep the codes. */
export function TwoFactorSetup({ username }: { username: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const codeId = useId();
  const [step, setStep] = useState<Step>('install');
  const [setup, setSetup] = useState<TotpSetupDto | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const started = useRef(false);

  const start = useCallback(() => {
    setLoadError(null);
    api<TotpSetupDto>('POST', '/auth/2fa/setup').then(setSetup).catch(setLoadError);
  }, []);

  useEffect(() => {
    // the secret is made once per page visit, even when React runs this effect twice in development
    if (started.current) return;
    started.current = true;
    start();
  }, [start]);

  async function confirm(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ recoveryCodes: string[] }>('POST', '/auth/2fa/confirm', {
        body: { code },
      });
      setRecovery(result.recoveryCodes);
      setStep('save');
    } catch (e) {
      setError(describeError(e));
      setCode('');
    } finally {
      setBusy(false);
    }
  }

  const heading = (title: string, body: string) => (
    <div className="grid gap-2">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-xs leading-relaxed text-muted-foreground">{body}</p>
    </div>
  );

  let content: ReactNode;
  if (step === 'save' && recovery) {
    content = (
      <RecoveryCodes
        codes={recovery}
        username={username}
        onDone={() => {
          router.replace('/');
          router.refresh();
        }}
      />
    );
  } else if (step === 'install') {
    content = (
      <div className="grid gap-5">
        {heading(t.twoFactor.installTitle, t.twoFactor.installBody)}
        <p className="rounded-2xl bg-muted px-4 py-3 text-xs text-muted-foreground">
          {t.twoFactor.installApps}
        </p>
        <Button size="lg" onClick={() => setStep('scan')}>
          {t.twoFactor.installDone}
        </Button>
      </div>
    );
  } else if (loadError) {
    content = <ErrorState onRetry={start} />;
  } else if (!setup) {
    content = <Skeleton className="h-72 w-full rounded-xl" aria-label={t.common.loading} />;
  } else if (step === 'scan') {
    content = (
      <div className="grid gap-5">
        {heading(t.twoFactor.scanTitle, t.twoFactor.scanBody)}
        <div className="grid justify-items-center gap-3">
          <QrCode modules={setup.modules} label={t.twoFactor.qrLabel} />
          <p className="text-center text-xs text-muted-foreground">{t.twoFactor.manual}</p>
          <p className="num rounded-md bg-muted px-3 py-2 font-mono text-sm break-all select-all">
            {setup.secret}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              if (await copyText(setup.secret)) {
                toast({ title: t.twoFactor.keyCopied, tone: 'success' });
              }
            }}
          >
            <Copy className="size-4" aria-hidden="true" />
            {t.twoFactor.copyKey}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" size="lg" onClick={() => setStep('install')}>
            {t.twoFactor.back}
          </Button>
          <Button size="lg" onClick={() => setStep('verify')}>
            {t.twoFactor.scanDone}
          </Button>
        </div>
      </div>
    );
  } else {
    content = (
      <form onSubmit={confirm} className="grid gap-5">
        {heading(t.twoFactor.verifyTitle, t.twoFactor.verifyBody)}
        <div className="grid gap-2">
          <Label htmlFor={codeId}>{t.twoFactor.enter}</Label>
          <Input
            id={codeId}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            required
            autoFocus
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              setError(null);
              setStep('scan');
            }}
          >
            {t.twoFactor.back}
          </Button>
          <Button type="submit" size="lg" disabled={busy || code.length !== 6}>
            {t.twoFactor.confirm}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="grid gap-6">
      <div className="print:hidden">
        <StepIndicator step={step} />
      </div>
      {content}
    </div>
  );
}
