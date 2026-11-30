'use client';

import { Check, Copy, Plus } from 'lucide-react';
import { useState } from 'react';
import { useConfirm } from '@/components/feedback/feedback-provider';
import { PageHeader } from '@/components/layout/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { RowActions } from '@/components/ui/row-actions';
import type { UserRole } from '@/domain/enums';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { CredentialDto, RegionDto, UserDto } from '@/lib/api-schemas';
import { copyText } from '@/lib/browser-files';
import { formatDateTime } from '@/lib/format';
import { handoverText } from '@/lib/handover';
import { fill } from '@/lib/i18n/fill';
import { idStaff as t } from '@/lib/i18n/id-staff';
import { useAsync } from '@/lib/use-async';
import { useDebouncedValue } from '@/lib/use-debounced';
import { ChangeUsernameDialog } from './change-username-dialog';
import { CsvImportButton } from './csv-import';
import { EmptyLine, Panel } from './panels';
import { SetPasswordDialog } from './set-password-dialog';
import { SortableTable } from './sortable-table';
import { WorkplacesDialog } from './workplaces-dialog';

function CredentialBox({
  credential,
  onClose,
}: {
  credential: CredentialDto;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [instructionsCopied, setInstructionsCopied] = useState(false);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.dash.users.temporary}</DialogTitle>
          <DialogDescription>{t.dash.users.temporaryHint}</DialogDescription>
        </DialogHeader>
        <dl className="grid gap-2 rounded-2xl bg-card clay-flat p-3 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.dash.users.username}</dt>
            <dd className="font-medium">{credential.user.username}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-muted-foreground">{t.dash.users.temporary}</dt>
            <dd className="num font-mono text-base font-semibold select-all">
              {credential.temporaryPassword}
            </dd>
          </div>
        </dl>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={async () => {
              setCopied(await copyText(credential.temporaryPassword));
            }}
          >
            {copied ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {copied ? t.dash.users.copied : t.dash.users.copy}
          </Button>
          <Button
            variant="outline"
            onClick={async () => {
              setInstructionsCopied(
                await copyText(
                  handoverText({
                    fullName: credential.user.fullName,
                    username: credential.user.username,
                    temporaryPassword: credential.temporaryPassword,
                    role: credential.user.role,
                    origin: window.location.origin,
                  }),
                ),
              );
            }}
          >
            {instructionsCopied ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Copy className="size-4" aria-hidden="true" />
            )}
            {instructionsCopied ? t.dash.users.instructionsCopied : t.dash.users.copyInstructions}
          </Button>
          <Button onClick={onClose}>{t.common.done}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Edit =
  | { kind: 'form'; user: UserDto | null }
  | { kind: 'reset'; user: UserDto }
  | { kind: 'setpw'; user: UserDto }
  | { kind: 'username'; user: UserDto }
  | { kind: 'workplaces'; user: UserDto };

/** The roles an account of each role may hand out: a Superadmin only by a Superadmin (D125). */
const ROLE_CHOICES: Record<'SUPERADMIN' | 'MANAGER' | 'SPV', readonly UserRole[]> = {
  SUPERADMIN: ['SUPERADMIN', 'MANAGER', 'SPV', 'BA'],
  MANAGER: ['MANAGER', 'SPV', 'BA'],
  SPV: ['BA'],
};

export function UsersScreen({
  me,
  isManager,
  isSuperadmin,
}: {
  me: string;
  isManager: boolean;
  isSuperadmin: boolean;
}) {
  const [text, setText] = useState('');
  const q = useDebouncedValue(text.trim(), 300);
  const [role, setRole] = useState('');
  const [regionId, setRegionId] = useState('');
  const [edit, setEdit] = useState<Edit | null>(null);
  const [credential, setCredential] = useState<CredentialDto | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({
    username: '',
    fullName: '',
    email: '',
    phone: '',
    role: 'BA' as UserRole,
    regionId: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const regions = useAsync(() => api<{ items: RegionDto[] }>('GET', '/regions'), []);
  const list = useAsync(
    () =>
      api<{ items: UserDto[] }>('GET', '/users', {
        query: {
          limit: 100,
          ...(q && { q }),
          ...(role && { role }),
          ...(regionId && { regionId }),
        },
      }),
    [q, role, regionId],
  );

  function openForm(user: UserDto | null) {
    setError(null);
    setForm(
      user
        ? {
            username: user.username,
            fullName: user.fullName,
            email: user.email ?? '',
            phone: '',
            role: user.role,
            regionId: user.regionId ?? '',
          }
        : {
            username: '',
            fullName: '',
            email: '',
            phone: '',
            role: 'BA',
            regionId: regions.status === 'ready' ? (regions.data.items[0]?.id ?? '') : '',
          },
    );
    setEdit({ kind: 'form', user });
  }

  const { confirm } = useConfirm();

  async function run(work: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveForm() {
    if (edit?.kind !== 'form') return;
    const user = edit.user;
    const ok = await confirm(
      user
        ? {
            title: fill(t.confirm.user.saveTitle, { name: user.fullName }),
            body: t.confirm.user.saveBody,
            confirmLabel: t.confirm.user.saveConfirm,
          }
        : {
            title: fill(t.confirm.user.createTitle, { name: form.fullName.trim() }),
            body: fill(t.confirm.user.createBody, {
              role: t.account.role[isManager ? form.role : 'BA'],
            }),
            confirmLabel: t.confirm.user.createConfirm,
          },
    );
    if (!ok) return;
    await run(async () => {
      if (user) {
        await api('PATCH', `/users/${user.id}`, {
          body: {
            fullName: form.fullName,
            email: form.email || null,
            ...(isManager && user.id !== me && { role: form.role }),
            ...(form.role === 'BA' && { regionId: form.regionId }),
          },
        });
        setNotice(t.dash.users.saved);
      } else {
        const result = await api<CredentialDto>('POST', '/users', {
          body: {
            username: form.username,
            fullName: form.fullName,
            email: form.email || null,
            phone: form.phone || null,
            role: isManager ? form.role : 'BA',
            regionId: form.role === 'BA' || !isManager ? form.regionId : null,
          },
        });
        setCredential(result);
      }
      setEdit(null);
      list.reload();
    });
  }

  async function toggleActive(user: UserDto) {
    const off = user.isActive;
    const ok = await confirm({
      title: fill(off ? t.confirm.user.deactivateTitle : t.confirm.user.activateTitle, {
        name: user.fullName,
      }),
      body: off ? t.confirm.user.deactivateBody : t.confirm.user.activateBody,
      confirmLabel: off ? t.confirm.user.deactivateConfirm : t.confirm.user.activateConfirm,
      tone: off ? 'danger' : 'default',
    });
    if (!ok) return;
    await run(async () => {
      await api('PATCH', `/users/${user.id}`, { body: { isActive: !user.isActive } });
      list.reload();
    });
  }

  const roleOptions = ROLE_CHOICES[isSuperadmin ? 'SUPERADMIN' : isManager ? 'MANAGER' : 'SPV'];
  return (
    <div className="grid gap-6">
      <PageHeader
        title={t.dash.users.title}
        note={!isManager ? t.dash.users.spvNote : null}
        actions={
          <>
            {isManager ? (
              <CsvImportButton
                endpoint="/users/import"
                columns="username, full_name, region, email, phone"
                title={t.dash.users.importBa}
                onDone={list.reload}
              />
            ) : null}
            <Button onClick={() => openForm(null)}>
              <Plus className="size-4" aria-hidden="true" />
              {t.dash.users.create}
            </Button>
          </>
        }
      />
      {notice ? (
        <p role="status" className="rounded-lg bg-success-soft px-3 py-2 text-sm text-success">
          {notice}
        </p>
      ) : null}
      {error && !edit ? (
        <p role="alert" className="rounded-lg bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 max-sm:[&>*:first-child]:col-span-2">
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.users.search}
          <Input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t.dash.users.search}
            maxLength={100}
            autoComplete="off"
          />
        </label>
        {isManager ? (
          <label className="grid gap-1 text-xs font-medium text-muted-foreground">
            {t.dash.users.filterRole}
            <NativeSelect value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">{t.dash.users.all}</option>
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {t.account.role[r]}
                </option>
              ))}
            </NativeSelect>
          </label>
        ) : null}
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">
          {t.dash.users.filterRegion}
          <NativeSelect value={regionId} onChange={(e) => setRegionId(e.target.value)}>
            <option value="">{t.dash.users.all}</option>
            {regions.status === 'ready' &&
              regions.data.items.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
          </NativeSelect>
        </label>
      </div>

      <Panel
        title={t.dash.users.title}
        status={list.status}
        onRetry={list.reload}
        errorTitle={t.dash.users.loadFailed}
      >
        {list.status === 'ready' ? (
          <SortableTable<UserDto>
            caption={t.dash.users.title}
            rows={list.data.items}
            rowKey={(u) => u.id}
            initialSort={{ key: 'name', direction: 'asc' }}
            empty={
              <EmptyLine
                title={q || role || regionId ? t.dash.users.noMatch : t.dash.users.empty}
                hint={t.dash.users.emptyHint}
              />
            }
            columns={[
              {
                key: 'name',
                header: t.common.name,
                sortValue: (u) => u.fullName,
                cell: (u) => (
                  <div>
                    <p className="font-medium">
                      {u.fullName}{' '}
                      {u.isDummy ? <Badge variant="outline">{t.dash.master.dummy}</Badge> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">{u.username}</p>
                  </div>
                ),
              },
              {
                key: 'role',
                header: t.dash.users.role,
                sortValue: (u) => u.role,
                cell: (u) => t.account.role[u.role],
              },
              {
                key: 'region',
                header: t.dash.users.region,
                sortValue: (u) => u.regionName ?? '',
                cell: (u) => u.regionName ?? '-',
              },
              {
                key: 'workplaces',
                header: t.dash.users.workplaces.column,
                sortValue: (u) => u.workplaceCount ?? -1,
                cell: (u) =>
                  u.role !== 'BA' ? (
                    '-'
                  ) : u.workplaceCount ? (
                    fill(t.dash.users.workplaces.count, { n: u.workplaceCount })
                  ) : (
                    <span className="text-warning">{t.dash.users.workplaces.notSet}</span>
                  ),
              },
              {
                key: 'login',
                header: t.dash.users.lastLogin,
                sortValue: (u) => u.lastLoginAt ?? '',
                cell: (u) =>
                  u.lastLoginAt ? formatDateTime(new Date(u.lastLoginAt)) : t.dash.users.never,
              },
              {
                key: 'status',
                header: t.dash.users.status,
                cell: (u) => (
                  <span className="flex flex-wrap gap-1">
                    <Badge variant={u.isActive ? 'secondary' : 'outline'}>
                      {u.isActive ? t.dash.users.active : t.dash.users.inactive}
                    </Badge>
                    {u.mustChangePassword ? (
                      <Badge variant="outline">{t.dash.users.mustChange}</Badge>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: t.common.actions,
                cell: (u) => (
                  <RowActions
                    primary={{ label: t.common.edit, onSelect: () => openForm(u) }}
                    moreLabel={fill(t.dash.users.moreActions, { name: u.fullName })}
                    more={[
                      ...(u.role === 'BA'
                        ? [
                            {
                              label: t.dash.users.workplaces.action,
                              onSelect: () => setEdit({ kind: 'workplaces', user: u }),
                            },
                          ]
                        : []),
                      {
                        label: t.dash.users.resetPassword,
                        onSelect: () => setEdit({ kind: 'reset', user: u }),
                      },
                      ...(isSuperadmin
                        ? [
                            {
                              label: t.admin.system.password.action,
                              onSelect: () => setEdit({ kind: 'setpw', user: u }),
                            },
                            {
                              label: t.admin.system.username.action,
                              onSelect: () => setEdit({ kind: 'username', user: u }),
                            },
                          ]
                        : []),
                      ...(u.id !== me
                        ? [
                            {
                              label: u.isActive ? t.dash.users.deactivate : t.dash.users.activate,
                              disabled: busy,
                              ...(u.isActive ? { tone: 'danger' as const } : {}),
                              onSelect: () => void toggleActive(u),
                            },
                          ]
                        : []),
                    ]}
                  />
                ),
              },
            ]}
          />
        ) : null}
      </Panel>

      {edit?.kind === 'form' ? (
        <Dialog open onOpenChange={(open) => !open && setEdit(null)}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>
                {edit.user ? t.dash.users.editTitle : t.dash.users.createTitle}
              </DialogTitle>
              <DialogDescription>
                {edit.user?.id === me
                  ? t.dash.users.selfNote
                  : isManager
                    ? t.dash.users.regionHint
                    : t.dash.users.spvNote}
              </DialogDescription>
            </DialogHeader>
            {!edit.user ? (
              <Field label={t.dash.users.username} hint={t.dash.users.usernameHint}>
                <Input
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
                  autoCapitalize="none"
                  autoComplete="off"
                  maxLength={32}
                />
              </Field>
            ) : null}
            <Field label={t.dash.users.fullName}>
              <Input
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                maxLength={100}
              />
            </Field>
            <Field label={t.dash.users.email}>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </Field>
            {!edit.user ? (
              <Field label={t.dash.users.phone}>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  maxLength={30}
                />
              </Field>
            ) : null}
            {isManager ? (
              <Field label={t.dash.users.role}>
                <NativeSelect
                  value={form.role}
                  disabled={edit.user?.id === me}
                  onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                >
                  {roleOptions.map((r) => (
                    <option key={r} value={r}>
                      {t.account.role[r]}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            ) : null}
            {form.role === 'BA' || !isManager ? (
              <Field label={t.dash.users.region} hint={t.dash.users.regionHint}>
                <NativeSelect
                  value={form.regionId}
                  onChange={(e) => setForm({ ...form, regionId: e.target.value })}
                >
                  <option value="">-</option>
                  {regions.status === 'ready' &&
                    regions.data.items.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                </NativeSelect>
              </Field>
            ) : null}
            {error ? (
              <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEdit(null)}>
                {t.common.cancel}
              </Button>
              <Button
                disabled={
                  busy ||
                  form.fullName.trim().length < 2 ||
                  (!edit.user && form.username.trim().length < 3) ||
                  (form.role === 'BA' && !form.regionId)
                }
                onClick={saveForm}
              >
                {t.common.save}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {edit?.kind === 'reset' ? (
        <Dialog open onOpenChange={(open) => !open && setEdit(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {fill(t.dash.users.resetTitle, { name: edit.user.fullName })}
              </DialogTitle>
              <DialogDescription>{t.dash.users.resetHint}</DialogDescription>
            </DialogHeader>
            {error ? (
              <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button variant="outline" onClick={() => setEdit(null)}>
                {t.common.cancel}
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    setCredential(
                      await api<CredentialDto>('POST', `/users/${edit.user.id}/reset-password`),
                    );
                    setEdit(null);
                    list.reload();
                  })
                }
              >
                {t.dash.users.resetPassword}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      ) : null}

      {edit?.kind === 'setpw' ? (
        <SetPasswordDialog
          user={edit.user}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null);
            setNotice(t.admin.system.password.saved);
            list.reload();
          }}
        />
      ) : null}

      {edit?.kind === 'workplaces' ? (
        <WorkplacesDialog
          user={edit.user}
          onClose={() => setEdit(null)}
          onSaved={() => {
            setEdit(null);
            list.reload();
          }}
        />
      ) : null}

      {edit?.kind === 'username' ? (
        <ChangeUsernameDialog
          user={edit.user}
          isSelf={edit.user.id === me}
          onClose={() => setEdit(null)}
          onDone={() => {
            setEdit(null);
            setNotice(t.admin.system.username.saved);
            list.reload();
          }}
        />
      ) : null}

      {credential ? (
        <CredentialBox credential={credential} onClose={() => setCredential(null)} />
      ) : null}
    </div>
  );
}
