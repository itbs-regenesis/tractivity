'use client';

import { Bell, BellOff, Send } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useToast } from '@/components/feedback/feedback-provider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { ApiError, api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { NotificationConfigDto, TestResultDto } from '@/lib/api-schemas-notify';
import { fill } from '@/lib/i18n/fill';
import { idNotify as n } from '@/lib/i18n/id-notify';
import {
  currentSubscription,
  disablePush,
  enablePush,
  needsHomeScreenInstall,
  notificationPermission,
  pushSupported,
} from '@/lib/push-client';
import { useAsync } from '@/lib/use-async';

type Device = 'checking' | 'unsupported' | 'denied' | 'off' | 'on';

/**
 * The notification settings of one person (D147), on the account page of every role: turn the
 * notifications on or off for this device, choose which kinds to receive, and send a test.
 */
export function NotificationCard({ staff }: { staff: boolean }) {
  const { toast } = useToast();
  const config = useAsync(() => api<NotificationConfigDto>('GET', '/notifications'), []);
  const [device, setDevice] = useState<Device>('checking');
  const [busy, setBusy] = useState(false);
  const [kinds, setKinds] = useState<NotificationConfigDto['kinds']>([]);
  const labelBase = useId();

  const ready = config.status === 'ready' ? config.data : null;

  useEffect(() => {
    if (ready) setKinds(ready.kinds);
  }, [ready]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!pushSupported()) return alive && setDevice('unsupported');
      if (notificationPermission() === 'denied') return alive && setDevice('denied');
      const sub = await currentSubscription();
      if (alive) setDevice(sub && notificationPermission() === 'granted' ? 'on' : 'off');
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    if (!ready?.publicKey) return;
    setBusy(true);
    const result = await enablePush(ready.publicKey);
    setBusy(false);
    if (result === 'ok') {
      setDevice('on');
      config.reload();
    } else if (result === 'denied') {
      setDevice('denied');
    } else {
      toast({ tone: 'error', title: n.card.failed });
    }
  }

  async function turnOff() {
    setBusy(true);
    try {
      await disablePush();
      setDevice('off');
      config.reload();
    } finally {
      setBusy(false);
    }
  }

  async function toggle(kind: string, enabled: boolean) {
    const next = kinds.map((k) => (k.kind === kind ? { ...k, enabled } : k));
    setKinds(next);
    try {
      await api<NotificationConfigDto>('PUT', '/notifications/preferences', {
        body: { disabledKinds: next.filter((k) => !k.enabled).map((k) => k.kind) },
      });
      toast({ tone: 'success', title: n.card.saved });
    } catch (error) {
      setKinds(kinds);
      toast({ tone: 'error', title: describeError(error) });
    }
  }

  async function sendTest() {
    setBusy(true);
    try {
      const result = await api<TestResultDto>('POST', '/notifications/test');
      // the exact reason, in the words of what the server saw (R10)
      const text = fill(n.testReason[result.reason] ?? n.card.failed, {
        status: result.status ?? '-',
      });
      toast({
        tone:
          result.reason === 'OK' ? 'success' : result.reason === 'NO_DEVICES' ? 'info' : 'error',
        title: result.reason === 'OK' ? n.card.testSent : text,
      });
      if (result.removed > 0) {
        // the server dropped a device the browser had given up: show the card as it is now
        setDevice('off');
        config.reload();
      }
    } catch (error) {
      const reason = error instanceof ApiError ? error.details.reason : undefined;
      toast({
        tone: 'error',
        title:
          typeof reason === 'string' && n.statusReason[reason]
            ? `${n.card.testFailedTitle}: ${n.statusReason[reason]}.`
            : describeError(error),
      });
    } finally {
      setBusy(false);
    }
  }

  let message: string | null = null;
  if (config.status === 'error') message = n.card.loadFailed;
  else if (ready && !ready.configured) {
    const why = ready.status.reason ? n.statusReason[ready.status.reason] : null;
    message = `${ready.status.state === 'BROKEN' ? n.card.statusBroken : n.card.statusOff}${why ? ` (${why}).` : ''} ${n.card.adminHint}`;
  } else if (device === 'unsupported')
    message = needsHomeScreenInstall() ? n.card.iosHint : n.card.unsupported;
  else if (device === 'denied') message = n.card.denied;

  return (
    <Card>
      <CardHeader>
        <h2 className="font-heading leading-none font-semibold">{n.card.title}</h2>
      </CardHeader>
      <CardContent className="grid gap-4">
        <p className="text-sm text-muted-foreground">{staff ? n.card.introStaff : n.card.intro}</p>

        {message ? (
          <p role="status" className="rounded-2xl bg-muted px-4 py-3 text-sm">
            {message}
          </p>
        ) : null}

        {ready?.configured ? (
          <p className="text-xs text-muted-foreground">
            {n.card.statusOn} {ready.status.jobEnabled ? '' : n.card.jobOff}
          </p>
        ) : null}

        {ready?.configured && (device === 'off' || device === 'on') ? (
          <div className="grid gap-3">
            <p className="flex items-center gap-2 text-sm font-medium" aria-live="polite">
              {device === 'on' ? (
                <Bell className="size-4 text-primary-text" aria-hidden="true" />
              ) : (
                <BellOff className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
              {device === 'on' ? n.card.on : n.card.off}
              {ready.devices > 0 ? (
                <span className="text-muted-foreground">
                  {' '}
                  ({fill(n.card.devices, { n: ready.devices })})
                </span>
              ) : null}
            </p>
            {device === 'off' ? (
              <Button type="button" size="lg" onClick={turnOn} loading={busy}>
                <Bell aria-hidden="true" />
                {busy ? n.card.enabling : n.card.enable}
              </Button>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={sendTest}
                  disabled={busy}
                >
                  <Send aria-hidden="true" />
                  {n.card.test}
                </Button>
                <Button type="button" variant="ghost" size="lg" onClick={turnOff} disabled={busy}>
                  <BellOff aria-hidden="true" />
                  {n.card.disable}
                </Button>
              </div>
            )}
          </div>
        ) : null}

        {ready?.configured && kinds.length > 0 ? (
          <fieldset className="m-0 grid min-w-0 gap-1 border-0 p-0">
            <legend className="mb-1 text-sm font-bold">{n.card.kindsTitle}</legend>
            {kinds.map((k) => {
              const text = n.kinds[k.kind];
              const id = `${labelBase}-${k.kind}`;
              return (
                <div key={k.kind} className="flex min-h-14 items-center justify-between gap-4 py-1">
                  <div className="grid min-w-0 gap-0.5">
                    <span id={`${id}-l`} className="text-sm font-medium">
                      {text?.label ?? k.kind}
                    </span>
                    <span id={`${id}-d`} className="text-xs text-muted-foreground">
                      {text?.hint}
                    </span>
                  </div>
                  <Switch
                    size="lg"
                    checked={k.enabled}
                    onCheckedChange={(value) => toggle(k.kind, value)}
                    aria-labelledby={`${id}-l`}
                    aria-describedby={`${id}-d`}
                  />
                </div>
              );
            })}
          </fieldset>
        ) : null}
      </CardContent>
    </Card>
  );
}
