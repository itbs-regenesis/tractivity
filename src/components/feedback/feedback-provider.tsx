'use client';

import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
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
import { id as t } from '@/lib/i18n/id';
import { cn } from '@/lib/utils';
import { RateLimitWatcher } from './rate-limit-watcher';
import { SessionWatcher } from './session-watcher';

/* ------------------------------------------------------------------------------------------
 * One system for asking "are you sure?" and for saying "done": a promise based confirm dialog
 * (a bottom sheet on a phone, a centered dialog on a wide screen) and a small toaster. Nothing
 * here touches the browser's own dialogs, which scripts/check-rules.ts forbids.
 * ---------------------------------------------------------------------------------------- */

export type ConfirmOptions = {
  title: string;
  /** What will happen, in one or two sentences. */
  body?: ReactNode;
  /** A specific verb: "Ya, keluar", "Simpan KPI". Never "OK". */
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  /** A second way forward (for example "Keluar tetap" next to "Tunggu sinkron"). */
  secondary?: { label: string; tone?: 'default' | 'danger' };
  /** Asks for a written reason; the confirm button waits until it is long enough. */
  reason?: { label: string; placeholder?: string; minLength?: number };
};

export type Decision = 'confirm' | 'secondary' | 'cancel';
type Answer = { decision: Decision; reason: string };
type ReasonOptions = ConfirmOptions & { reason: NonNullable<ConfirmOptions['reason']> };

export type ToastInput = {
  title: string;
  body?: string;
  tone?: 'info' | 'success' | 'error';
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it goes away on its own. Errors stay until closed. */
  durationMs?: number;
};

type Feedback = {
  /** True when the person confirmed, false for cancel, Esc or the close button. */
  confirm(options: ConfirmOptions): Promise<boolean>;
  /** Like confirm, but also says which of two buttons was used. */
  decide(options: ConfirmOptions): Promise<Decision>;
  /** Confirm with a written reason: the reason, or null when cancelled. */
  ask(options: ReasonOptions): Promise<string | null>;
  toast(input: ToastInput): string;
  dismissToast(id: string): void;
};

const FeedbackContext = createContext<Feedback | null>(null);

export function useFeedback(): Feedback {
  const value = useContext(FeedbackContext);
  if (!value) throw new Error('useFeedback must be used inside FeedbackProvider');
  return value;
}
export const useConfirm = () => {
  const { confirm, decide, ask } = useFeedback();
  return { confirm, decide, ask };
};
export const useToast = () => {
  const { toast, dismissToast } = useFeedback();
  return { toast, dismissToast };
};

/* ---- toaster ---------------------------------------------------------------------------- */

type ToastItem = ToastInput & { id: string; leaving: boolean };
const MAX_TOASTS = 3;
const DEFAULT_MS = 4000;
const LEAVE_MS = 200;

const TONE_ICON = {
  info: { Icon: Info, color: 'text-info' },
  success: { Icon: CircleCheck, color: 'text-success' },
  error: { Icon: CircleAlert, color: 'text-danger' },
} as const;

function Toaster({ items, onDismiss }: { items: ToastItem[]; onDismiss: (id: string) => void }) {
  return (
    <section
      aria-label={t.feedback.region}
      className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--bottom-ui)+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 sm:inset-x-auto sm:right-4 sm:items-end"
    >
      {items.map((item) => {
        const { Icon, color } = TONE_ICON[item.tone ?? 'info'];
        return (
          <div
            key={item.id}
            role={item.tone === 'error' ? 'alert' : 'status'}
            data-state={item.leaving ? 'closed' : 'open'}
            className="clay pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl bg-card px-4 py-3 text-card-foreground duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:slide-out-to-bottom-2 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-2 sm:w-96"
          >
            <Icon className={cn('mt-0.5 size-5 shrink-0', color)} aria-hidden="true" />
            <div className="min-w-0 flex-1 py-0.5">
              <p className="text-sm font-semibold">{item.title}</p>
              {item.body ? (
                <p className="mt-0.5 text-sm text-muted-foreground">{item.body}</p>
              ) : null}
            </div>
            {item.action ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="-my-1 min-h-12 shrink-0 text-primary-text"
                onClick={() => {
                  item.action?.onClick();
                  onDismiss(item.id);
                }}
              >
                {item.action.label}
              </Button>
            ) : null}
            <button
              type="button"
              aria-label={t.feedback.dismiss}
              onClick={() => onDismiss(item.id)}
              className="-my-1 -mr-2 flex size-12 shrink-0 items-center justify-center rounded-2xl text-muted-foreground transition-colors hover:bg-secondary"
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </section>
  );
}

/* ---- confirm dialog --------------------------------------------------------------------- */

type Pending = {
  options: ConfirmOptions;
  resolve: (answer: Answer) => void;
  /** What had the focus when the question was asked: it gets the focus back afterwards. */
  opener: HTMLElement | null;
};

function ConfirmHost({
  pending,
  open,
  onAnswer,
}: {
  pending: Pending | null;
  open: boolean;
  onAnswer: (decision: Decision, reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const options = pending?.options;
  const minLength = options?.reason?.minLength ?? 3;
  // a new question starts with an empty reason
  const previous = useRef<Pending | null>(null);
  useEffect(() => {
    if (pending && pending !== previous.current) setReason('');
    previous.current = pending;
  }, [pending]);

  const needsReason = Boolean(options?.reason);
  const reasonOk = !needsReason || reason.trim().length >= minLength;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && onAnswer('cancel', reason)}>
      <DialogContent
        showCloseButton={false}
        className="max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-full max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:pb-[calc(1.5rem+env(safe-area-inset-bottom))] max-sm:data-[state=closed]:slide-out-to-bottom max-sm:data-[state=closed]:zoom-out-100 max-sm:data-[state=open]:slide-in-from-bottom max-sm:data-[state=open]:zoom-in-100"
        onCloseAutoFocus={(event) => {
          // Radix returns focus to a trigger; there is none here, so go back to what asked
          event.preventDefault();
          pending?.opener?.focus();
        }}
        onOpenAutoFocus={(event) => {
          // the safest choice gets the focus, not the destructive one
          if (!needsReason) {
            event.preventDefault();
            (event.currentTarget as HTMLElement)
              .querySelector<HTMLElement>('[data-confirm-cancel]')
              ?.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{options?.title}</DialogTitle>
          {options?.body ? (
            <DialogDescription asChild>
              <div className="text-sm text-muted-foreground">{options.body}</div>
            </DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{options?.title}</DialogDescription>
          )}
        </DialogHeader>
        {options?.reason ? (
          <div className="grid gap-2">
            <label htmlFor={reasonId} className="text-sm font-medium">
              {options.reason.label}
            </label>
            <Textarea
              id={reasonId}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={options.reason.placeholder}
              maxLength={300}
            />
          </div>
        ) : null}
        <DialogFooter className="max-sm:flex-col">
          <Button
            type="button"
            variant="outline"
            data-confirm-cancel
            onClick={() => onAnswer('cancel', reason)}
          >
            {options?.cancelLabel ?? t.feedback.cancel}
          </Button>
          {options?.secondary ? (
            <Button
              type="button"
              variant={options.secondary.tone === 'danger' ? 'destructive' : 'secondary'}
              onClick={() => onAnswer('secondary', reason)}
            >
              {options.secondary.label}
            </Button>
          ) : null}
          <Button
            type="button"
            variant={options?.tone === 'danger' ? 'destructive' : 'default'}
            disabled={!reasonOk}
            onClick={() => onAnswer('confirm', reason.trim())}
          >
            {options?.confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---- provider --------------------------------------------------------------------------- */

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, number>());
  const [pending, setPending] = useState<Pending | null>(null);
  const [open, setOpen] = useState(false);
  const queue = useRef<Pending[]>([]);
  const current = useRef<Pending | null>(null);

  const dismissToast = useCallback((toastId: string) => {
    const timer = timers.current.get(toastId);
    if (timer) window.clearTimeout(timer);
    timers.current.delete(toastId);
    setToasts((list) => list.map((x) => (x.id === toastId ? { ...x, leaving: true } : x)));
    window.setTimeout(() => setToasts((list) => list.filter((x) => x.id !== toastId)), LEAVE_MS);
  }, []);

  const toast = useCallback(
    (input: ToastInput): string => {
      const toastId = crypto.randomUUID();
      setToasts((list) => [...list, { ...input, id: toastId, leaving: false }].slice(-MAX_TOASTS));
      if ((input.tone ?? 'info') !== 'error') {
        timers.current.set(
          toastId,
          window.setTimeout(() => dismissToast(toastId), input.durationMs ?? DEFAULT_MS),
        );
      }
      return toastId;
    },
    [dismissToast],
  );

  const showNext = useCallback(() => {
    const next = queue.current.shift();
    if (!next) return;
    current.current = next;
    setPending(next);
    setOpen(true);
  }, []);

  const onAnswer = useCallback(
    (decision: Decision, reason: string) => {
      const answered = current.current;
      if (!answered) return;
      current.current = null;
      setOpen(false); // the dialog animates out; `pending` keeps its text until the next one
      answered.resolve({ decision, reason });
      // a question asked while this one was open follows once it has left
      window.setTimeout(showNext, 220);
    },
    [showNext],
  );

  const decideImpl = useCallback(
    (options: ConfirmOptions): Promise<Answer> =>
      new Promise((resolve) => {
        const active = document.activeElement;
        queue.current.push({
          options,
          resolve,
          opener: active instanceof HTMLElement && active !== document.body ? active : null,
        });
        if (!current.current) showNext();
      }),
    [showNext],
  );

  const value = useMemo<Feedback>(
    () => ({
      confirm: async (options) => (await decideImpl(options)).decision === 'confirm',
      decide: async (options) => (await decideImpl(options)).decision,
      ask: async (options) => {
        const answer = await decideImpl(options);
        return answer.decision === 'confirm' ? answer.reason : null;
      },
      toast,
      dismissToast,
    }),
    [decideImpl, toast, dismissToast],
  );

  useEffect(() => {
    const live = timers.current;
    return () => {
      for (const timer of live.values()) window.clearTimeout(timer);
    };
  }, []);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <SessionWatcher />
      <RateLimitWatcher />
      <Toaster items={toasts} onDismiss={dismissToast} />
      <ConfirmHost pending={pending} open={open} onAnswer={onAnswer} />
    </FeedbackContext.Provider>
  );
}
