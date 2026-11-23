import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { cn } from '@/lib/utils';
import type { SetupStatus } from '@/server/services/setup';

type Step = { key: string; done: boolean; title: string; detail: string; href: string };

/**
 * "Langkah awal" (D115): what the Manager still has to do before the numbers on this page mean
 * anything, worked out from the data itself on the server (services/setup.ts): KPIs with a target
 * (without them the Capaian page has nothing to score), every DA signed in once, and a first sale.
 * It disappears by itself when all three are done, so a running installation never sees it. Manager
 * only: the SPV cannot fix any of the three. It has no state and fetches nothing.
 */
export function SetupPanel({ status }: { status: SetupStatus }) {
  const withTarget = status.kpisWithTarget;
  const accounts = status.activeBas;
  const signedIn = status.signedInBas;
  const firstSale = status.hasSales;

  const steps: Step[] = [
    {
      key: 'kpi',
      done: withTarget > 0,
      title: t.dash.overview.setup.kpi,
      detail:
        withTarget > 0
          ? fill(t.dash.overview.setup.kpiDone, { n: withTarget })
          : t.dash.overview.setup.kpiTodo,
      href: '/dasbor/kpi',
    },
    {
      key: 'ba',
      done: accounts > 0 && signedIn === accounts,
      title: t.dash.overview.setup.ba,
      detail: fill(t.dash.overview.setup.baProgress, { n: signedIn, total: accounts }),
      href: '/dasbor/pengguna',
    },
    {
      key: 'sale',
      done: firstSale,
      title: t.dash.overview.setup.sale,
      detail: firstSale ? t.dash.overview.setup.saleDone : t.dash.overview.setup.saleTodo,
      href: '/dasbor/penjualan',
    },
  ];
  if (steps.every((step) => step.done)) return null;

  const left = steps.filter((step) => !step.done).length;
  return (
    <Card className="gap-4 py-5" data-no-print>
      <div className="grid gap-1 px-5">
        <h2 className="text-base leading-snug">{t.dash.overview.setup.title}</h2>
        <p className="text-sm text-muted-foreground">
          {fill(t.dash.overview.setup.hint, { n: left })}
        </p>
      </div>
      <ol className="grid gap-2 px-3 sm:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.key}>
            <Link
              href={step.href}
              className={cn(
                'group flex min-h-16 items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors duration-150 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                step.done ? 'hover:bg-accent' : 'bg-secondary hover:bg-accent',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                  step.done
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-card text-primary-text clay-flat',
                )}
              >
                {step.done ? <Check className="size-4" /> : index + 1}
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="text-sm font-bold">
                  {step.title}
                  <span className="sr-only">
                    {' '}
                    ({step.done ? t.dash.overview.setup.done : t.dash.overview.setup.todo})
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">{step.detail}</span>
              </span>
              <ArrowRight
                className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
