import { BookOpen, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { DevicesList } from '@/components/account/devices-list';
import { SignOutButton } from '@/components/account/sign-out-button';
import { TrustedDevicesList } from '@/components/account/trusted-devices-list';
import { TwoFactorCard } from '@/components/account/two-factor-card';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { PageHeader } from '@/components/layout/page-header';
import { NotificationCard } from '@/components/notifications/notification-card';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isStaffRole } from '@/domain/enums';
import { id as t } from '@/lib/i18n/id';
import { idHelp } from '@/lib/i18n/id-help';
import type { SessionUser } from '@/server/auth/sessions';

/** The account screen shared by DA, SPV and Manager. */
export function AccountView({ user }: { user: SessionUser }) {
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title={t.account.title} />

      <Card>
        <CardHeader>
          <CardTitle>{t.account.profile}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm sm:gap-x-6">
            <dt className="text-muted-foreground">{t.common.name}</dt>
            <dd className="font-medium">{user.fullName}</dd>
            <dt className="text-muted-foreground">{t.account.username}</dt>
            <dd className="font-medium">{user.username}</dd>
            <dt className="text-muted-foreground">{t.account.roleLabel}</dt>
            <dd className="font-medium">{t.account.role[user.role]}</dd>
          </dl>
        </CardContent>
      </Card>

      <Link
        href={user.role === 'BA' ? '/ba/bantuan' : '/dasbor/bantuan'}
        className="group flex min-h-16 items-center gap-4 rounded-[var(--radius-card)] bg-card px-5 py-3 clay-flat clay-interactive outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      >
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-primary-text">
          <BookOpen className="size-5" aria-hidden="true" />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="text-base font-bold">{idHelp.open}</span>
          <span className="text-sm text-muted-foreground">{idHelp.openHint}</span>
        </span>
        <ChevronRight
          className="size-5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </Link>

      <NotificationCard staff={isStaffRole(user.role)} />

      {isStaffRole(user.role) ? (
        <Card>
          <CardHeader>
            <CardTitle>{t.twoFactor.status}</CardTitle>
          </CardHeader>
          <CardContent>
            <TwoFactorCard username={user.username} />
          </CardContent>
        </Card>
      ) : null}

      {isStaffRole(user.role) ? (
        <Card>
          <CardHeader>
            <CardTitle>{t.trusted.title}</CardTitle>
            <p className="text-sm text-muted-foreground">{t.trusted.hint}</p>
          </CardHeader>
          <CardContent>
            <TrustedDevicesList />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t.account.devices}</CardTitle>
          <p className="text-sm text-muted-foreground">{t.account.devicesHint}</p>
        </CardHeader>
        <CardContent>
          <DevicesList />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.auth.changeTitle}</CardTitle>
          <p className="text-sm text-muted-foreground">{t.auth.changeIntroVoluntary}</p>
        </CardHeader>
        <CardContent>
          <ChangePasswordForm forced={false} />
        </CardContent>
      </Card>

      <SignOutButton variant={user.role === 'BA' ? 'ba' : 'staff'} />
      <p className="text-center text-xs text-muted-foreground">
        {t.account.version} {process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev'}
      </p>
    </div>
  );
}
