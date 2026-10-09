import { DevicesList } from '@/components/account/devices-list';
import { SignOutButton } from '@/components/account/sign-out-button';
import { ChangePasswordForm } from '@/components/auth/change-password-form';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { id as t } from '@/lib/i18n/id';
import type { SessionUser } from '@/server/auth/sessions';

/** The account screen shared by BA and supervisors. */
export function AccountView({ user }: { user: SessionUser }) {
  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <h1 className="text-2xl font-bold tracking-tight">{t.account.title}</h1>

      <Card>
        <CardHeader>
          <CardTitle>{t.account.profile}</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t.master.users.fullName}</dt>
            <dd className="font-medium">{user.fullName}</dd>
            <dt className="text-muted-foreground">{t.account.username}</dt>
            <dd className="font-medium">{user.username}</dd>
            <dt className="text-muted-foreground">{t.master.users.role}</dt>
            <dd className="font-medium">{t.account.role[user.role]}</dd>
          </dl>
        </CardContent>
      </Card>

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

      <SignOutButton />
      <p className="text-center text-xs text-muted-foreground">
        {t.account.version} {process.env.NEXT_PUBLIC_APP_VERSION ?? 'dev'}
      </p>
    </div>
  );
}
