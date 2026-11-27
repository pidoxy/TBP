import { useState, type FormEvent } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { Alert, Badge, Button, Card, ErrorAlert, Field, Input, Select, Spinner } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Role, User } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const ROLES: Role[] = ['CHW', 'CLINICIAN', 'ORG_ADMIN'];
interface Invite { id: string; email: string; role: Role; expiresAt: string }

export default function Team() {
  const t = useT(); const { me, loading } = useRequireAuth(['ORG_ADMIN']);
  const users = useAsync((s) => api.get<{ items: (User & { lastLoginAt?: string })[] }>('/users', s), [!!me]);
  const invites = useAsync((s) => api.get<{ items: Invite[] }>('/users/invites', s), [!!me]);
  const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('CHW'); const [busy, setBusy] = useState(false); const [err, setErr] = useState<ApiError | null>(null); const [ok, setOk] = useState(false);
  if (loading || !me) return <Splash />;

  async function invite(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null); setOk(false);
    try { await api.post('/users/invite', { email: email.trim(), role }); setEmail(''); setOk(true); await invites.reload(); } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  async function patch(id: string, body: object) { setErr(null); try { await api.patch(`/users/${id}`, body); await users.reload(); } catch (x) { setErr(x as ApiError); } }

  return (
    <AppShell title={t('team.title')} wide>
      <h1 className="mb-4 text-2xl font-semibold">{t('team.title')}</h1>
      <Card className="mb-5">
        <form onSubmit={invite} className="flex flex-col gap-3 sm:flex-row sm:items-end" noValidate>
          <div className="flex-1"><Field label={t('team.email')} htmlFor="ie" error={err?.fieldError('email')}><Input id="ie" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field></div>
          <div className="sm:w-72"><Field label={t('team.role')} htmlFor="ir"><Select id="ir" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}` as never)}</option>)}</Select></Field></div>
          <Button type="submit" loading={busy} disabled={!email}>{t('team.invite')}</Button>
        </form>
        {ok && <div className="mt-3"><Alert kind="success">{t('team.sent')}</Alert></div>}
        {err && !err.details.length && <div className="mt-3"><Alert>{err.message}</Alert></div>}
      </Card>

      <Card className="mb-5"><h2 className="mb-2 font-semibold">{t('team.roleHelp')}</h2>
        <dl className="grid gap-3 sm:grid-cols-3">{ROLES.map((r) => <div key={r}><dt className="font-semibold">{t(`role.${r}` as never)}</dt><dd className="text-[15px] text-ink-2">{t(`team.roleHelp.${r}` as never)}</dd></div>)}</dl></Card>

      {invites.data && invites.data.items.length > 0 && <Card className="mb-5"><h2 className="mb-2 font-semibold">{t('team.pending')}</h2><ul className="divide-y divide-line">
        {invites.data.items.map((i) => <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm"><span>{i.email} · {t(`role.${i.role}` as never)}</span><Button variant="ghost" className="min-h-9 px-3 text-sm" onClick={async () => { await api.del(`/users/invites/${i.id}`); await invites.reload(); }}>{t('team.revoke')}</Button></li>)}</ul></Card>}

      <ErrorAlert error={users.error} />
      {users.loading && !users.data ? <div className="flex justify-center py-10 text-brand-800"><Spinner /></div> : (
        <Card className="overflow-x-auto p-0"><table className="w-full text-left text-sm">
          <thead className="bg-canvas text-muted"><tr><th className="px-4 py-2">Name</th><th className="px-4 py-2">{t('auth.email')}</th><th className="px-4 py-2">{t('team.role')}</th><th className="px-4 py-2">{t('team.status')}</th><th className="px-4 py-2" /></tr></thead>
          <tbody className="divide-y divide-line">{users.data?.items.map((u) => (
            <tr key={u.id}><td className="px-4 py-2 font-medium">{u.firstName} {u.lastName}</td><td className="px-4 py-2">{u.email}</td>
              <td className="px-4 py-2">{u.id === me.user.id ? t(`role.${u.role}` as never) : <Select aria-label={t('team.role')} value={u.role} onChange={(e) => void patch(u.id, { role: e.target.value })} className="min-h-9 py-1">{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}` as never)}</option>)}</Select>}</td>
              <td className="px-4 py-2"><Badge tone={u.status === 'ACTIVE' ? 'green' : u.status === 'PENDING' ? 'amber' : 'slate'}>{u.status.toLowerCase()}</Badge></td>
              <td className="px-4 py-2 text-right">{u.id !== me.user.id && (u.status === 'DEACTIVATED' ? <Button variant="ghost" className="min-h-9 px-3 text-sm" onClick={() => void patch(u.id, { status: 'ACTIVE' })}>{t('team.reactivate')}</Button> : <Button variant="ghost" className="min-h-9 px-3 text-sm text-act-fg" onClick={() => void patch(u.id, { status: 'DEACTIVATED' })}>{t('team.deactivate')}</Button>)}</td></tr>))}</tbody></table></Card>)}
    </AppShell>
  );
}
