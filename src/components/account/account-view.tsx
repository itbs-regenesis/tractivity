import { DevicesList } from '@/components/account/devices-list';
import { SignOutButton } from '@/components/account/sign-out-button';
import { TrustedDevicesList } from '@/components/account/trusted-devices-list';
import { TwoFactorCard } from '@/components/account/two-factor-card';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { PageHeader } from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { isStaffRole } from '@/domain/enums';
import { id as t } from '@/lib/i18n/id';
import type { SessionUser } from '@/server/auth/sessions';

/** The account screen shared by BA, SPV and Manager. */
export function AccountView({ user }: { user: SessionUser }) {
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <PageHeader title={t.account.title} />

      <Card>
        <CardHeader>
          <CardTitle>{t.account.profile}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t.common.name}</dt>
            <dd className="font-medium">{user.fullName}</dd>
            <dt className="text-muted-foreground">{t.account.username}</dt>
            <dd className="font-medium">{user.username}</dd>
            <dt className="text-muted-foreground">{t.account.roleLabel}</dt>
            <dd className="font-medium">{t.account.role[user.role]}</dd>
          </dl>
        </CardContent>
      </Card>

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
