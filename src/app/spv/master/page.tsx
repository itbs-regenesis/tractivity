import type { Metadata } from 'next';
import { MasterData } from '@/components/master/master-data';
import { id } from '@/lib/i18n/id';
import { requireUser } from '@/server/auth/current-user';

export const metadata: Metadata = { title: id.master.title };

export default async function MasterDataPage() {
  const user = await requireUser('spv');
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold tracking-tight">{id.master.title}</h1>
      <MasterData currentUserId={user.id} />
    </>
  );
}
