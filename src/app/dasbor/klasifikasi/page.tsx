import type { Metadata } from 'next';
import { ClassificationScreen } from '@/components/dash/classification-screen';
import { isManagerRole } from '@/domain/enums';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: t.admin.classification.title };

export default async function Page() {
  const user = await requireUser(['MANAGER', 'SPV']);
  return <ClassificationScreen isManager={isManagerRole(user.role)} />;
}
