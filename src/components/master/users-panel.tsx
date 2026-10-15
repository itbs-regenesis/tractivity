'use client';

import { Copy, KeyRound, Plus } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import {
  Field,
  FORM_SHEET,
  ListShell,
  LoadMore,
  SearchBox,
  StatusBadge,
} from '@/components/master/parts';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { ScrollRegion } from '@/components/ui/scroll-region';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { api } from '@/lib/api-client';
import { describeError } from '@/lib/api-error-message';
import type { CredentialDto, UserDto } from '@/lib/api-schemas';
import { formatDateTime } from '@/lib/format';
import { id as t } from '@/lib/i18n/id';
import { usePagedList } from '@/lib/use-paged-list';

export function UsersPanel({ currentUserId }: { currentUserId: string }) {
  const [search, setSearch] = useState('');
  const list = usePagedList<UserDto>('/users', { q: search || undefined, limit: 50 });
  const [editing, setEditing] = useState<UserDto | 'new' | null>(null);
  const [resetting, setResetting] = useState<UserDto | null>(null);
  const [credential, setCredential] = useState<CredentialDto | null>(null);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox placeholder={t.master.search} onSearch={setSearch} />
        <Button type="button" onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          {t.master.add}
        </Button>
      </div>
      <ListShell
        status={list.status}
        onRetry={list.reload}
        isEmpty={list.items.length === 0}
        searching={Boolean(search)}
      >
        <ScrollRegion className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b bg-muted text-left text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">{t.master.users.username}</th>
                <th className="px-4 py-3 font-medium">{t.master.users.role}</th>
                <th className="px-4 py-3 font-medium">{t.master.users.lastLogin}</th>
                <th className="px-4 py-3 font-medium">{t.master.products.status}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.items.map((u) => (
                <tr key={u.id} className="border-b last:border-0">
                  <td className="px-4 py-3">
                    <span className="block font-mono">{u.username}</span>
                    <span className="block text-muted-foreground">{u.fullName}</span>
                  </td>
                  <td className="px-4 py-3">{t.account.role[u.role]}</td>
                  <td className="px-4 py-3">
                    {u.lastLoginAt ? formatDateTime(new Date(u.lastLoginAt)) : t.master.users.never}
                    {u.mustChangePassword && (
                      <span className="block text-xs text-warning">
                        {t.master.users.mustChange}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge active={u.isActive} />
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(u)}>
                      {t.master.edit}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setResetting(u)}
                      aria-label={`${t.master.users.resetPassword}: ${u.username}`}
                    >
                      <KeyRound aria-hidden="true" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
        <LoadMore hasMore={list.hasMore} loading={list.loadingMore} onClick={list.loadMore} />
      </ListShell>

      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className={FORM_SHEET}>
          {editing !== null && (
            <UserForm
              key={editing === 'new' ? 'new' : editing.id}
              user={editing === 'new' ? null : editing}
              isSelf={editing !== 'new' && editing.id === currentUserId}
              onSaved={(created) => {
                setEditing(null);
                list.reload();
                if (created) setCredential(created);
              }}
            />
          )}
        </SheetContent>
      </Sheet>

      <ResetDialog
        user={resetting}
        onClose={() => setResetting(null)}
        onReset={(result) => {
          setResetting(null);
          setCredential(result);
          list.reload();
        }}
      />
      <CredentialDialog credential={credential} onClose={() => setCredential(null)} />
    </div>
  );
}

function UserForm({
  user,
  isSelf,
  onSaved,
}: {
  user: UserDto | null;
  isSelf: boolean;
  onSaved: (created: CredentialDto | null) => void;
}) {
  const [username, setUsername] = useState(user?.username ?? '');
  const [fullName, setFullName] = useState(user?.fullName ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [role, setRole] = useState<'sales' | 'spv'>(user?.role ?? 'sales');
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (user) {
        await api('PATCH', `/users/${user.id}`, {
          body: { fullName, phone: phone.trim() || null, ...(!isSelf && { role, isActive }) },
        });
        onSaved(null);
      } else {
        const created = await api<CredentialDto>('POST', '/users', {
          body: { username, fullName, phone: phone.trim() || null, role },
        });
        onSaved(created);
      }
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-4 px-4 pb-6">
      <SheetHeader className="px-0">
        <SheetTitle>{user ? t.master.users.editTitle : t.master.users.newTitle}</SheetTitle>
        <SheetDescription>
          {isSelf
            ? t.master.users.selfLocked
            : user && !isActive
              ? t.master.users.deactivateWarn
              : ''}
        </SheetDescription>
      </SheetHeader>
      <Field label={t.master.users.username}>
        {(p) => (
          <Input
            {...p}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            disabled={user !== null}
            required
            autoCapitalize="none"
            maxLength={32}
          />
        )}
      </Field>
      <Field label={t.master.users.fullName}>
        {(p) => (
          <Input
            {...p}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            maxLength={120}
          />
        )}
      </Field>
      <Field label={t.master.users.phone}>
        {(p) => (
          <Input
            {...p}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            maxLength={30}
          />
        )}
      </Field>
      <Field label={t.master.users.role}>
        {(p) => (
          <NativeSelect
            {...p}
            value={role}
            onChange={(e) => setRole(e.target.value as 'sales' | 'spv')}
            disabled={isSelf}
          >
            <option value="sales">{t.account.role.sales}</option>
            <option value="spv">{t.account.role.spv}</option>
          </NativeSelect>
        )}
      </Field>
      {user && (
        <div className="flex items-center justify-between rounded-lg border px-4 py-3">
          <span id="user-active-label" className="font-medium">
            {t.master.active}
          </span>
          <Switch
            checked={isActive}
            onCheckedChange={setIsActive}
            disabled={isSelf}
            aria-labelledby="user-active-label"
          />
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" disabled={busy}>
        {busy ? t.master.saving : t.master.save}
      </Button>
    </form>
  );
}

function ResetDialog({
  user,
  onClose,
  onReset,
}: {
  user: UserDto | null;
  onClose: () => void;
  onReset: (result: CredentialDto) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      onReset(await api<CredentialDto>('POST', `/users/${user.id}/reset-password`));
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  }

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.master.users.resetPassword}</DialogTitle>
          <DialogDescription>
            {user?.fullName} ({user?.username}). {t.master.users.resetConfirm}
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t.master.cancel}
          </Button>
          <Button type="button" variant="destructive" onClick={confirm} disabled={busy}>
            {busy ? t.master.saving : t.master.users.resetPassword}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CredentialDialog({
  credential,
  onClose,
}: {
  credential: CredentialDto | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    if (!credential) return;
    try {
      await navigator.clipboard.writeText(credential.temporaryPassword);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <Dialog open={credential !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.master.users.credentialTitle}</DialogTitle>
          <DialogDescription>{t.master.users.credentialHint}</DialogDescription>
        </DialogHeader>
        {credential && (
          <div className="grid gap-3">
            <p className="text-sm">
              {credential.user.fullName} ·{' '}
              <span className="font-mono">{credential.user.username}</span>
            </p>
            <div className="flex items-center gap-2 rounded-lg border bg-muted px-4 py-3">
              <code
                data-testid="temporary-password"
                className="flex-1 font-mono text-lg tracking-wide select-all"
              >
                {credential.temporaryPassword}
              </code>
              <Button type="button" variant="outline" size="sm" onClick={copy}>
                <Copy aria-hidden="true" />
                {copied ? t.master.users.credentialCopied : t.master.users.credentialCopy}
              </Button>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t.master.users.done}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
