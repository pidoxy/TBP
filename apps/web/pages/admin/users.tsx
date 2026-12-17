import { useState, type FormEvent } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { ChatPage, Group, Panel, PersonCard, TextBar } from '@/components/core/chat';
import { Alert, Button, ErrorAlert, Field, Input, Modal, pillCls, Select, Spinner } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Role, User } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

const ROLES: Role[] = ['ORG_ADMIN', 'CLINICIAN', 'CHW'];
interface Invite { id: string; email: string; role: Role; expiresAt: string }

export default function Team() {
  const t = useT(); const { me, loading } = useRequireAuth(['ORG_ADMIN']);
  const users = useAsync((s) => api.get<{ items: (User & { lastLoginAt?: string })[] }>('/users', s), [!!me]);
  const invites = useAsync((s) => api.get<{ items: Invite[] }>('/users/invites', s), [!!me]);
  const [email, setEmail] = useState(''); const [role, setRole] = useState<Role>('CHW'); const [busy, setBusy] = useState(false); const [err, setErr] = useState<ApiError | null>(null); const [ok, setOk] = useState(false);
  const [inviting, setInviting] = useState(false); const [editing, setEditing] = useState<string | null>(null);
  if (loading || !me) return <Splash />;

  async function invite(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null); setOk(false);
    try { await api.post('/users/invite', { email: email.trim(), role }); setEmail(''); setOk(true); setInviting(false); await invites.reload(); } catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  async function patch(id: string, body: object) { setErr(null); try { await api.patch(`/users/${id}`, body); await users.reload(); } catch (x) { setErr(x as ApiError); } }

  const person = users.data?.items.find((u) => u.id === editing);
  const status = (x: string) => x.charAt(0) + x.slice(1).toLowerCase();
  const invite1 = () => { setErr(null); setOk(false); setInviting(true); };
  return (
    <AppShell title={t('team.title')}>
      <ChatPage title={t('team.title')}
        pills={<button type="button" onClick={invite1} className={pillCls(true)}>{t('team.invite')}</button>}
        bar={<TextBar type="email" label={t('team.emailInvite')} sendLabel={t('common.send')} value={email} onChange={setEmail} onSubmit={invite1} />}
        panel={<Panel title={t('panel.title')}>{[...ROLES].reverse().map((r) => <div key={r}><p>{t(`role.${r}` as never)}</p><p>{t(`team.roleHelp.${r}` as never)}</p></div>)}</Panel>}>
        {ok && <div className="mb-4"><Alert kind="success">{t('team.sent')}</Alert></div>}
        {err && !inviting && !person && <div className="mb-4"><Alert>{err.message}</Alert></div>}
        <ErrorAlert error={users.error} />
        {users.loading && !users.data ? <div className="flex justify-center py-10 text-brand-800"><Spinner /></div>
          : ROLES.map((r) => { const g = users.data?.items.filter((u) => u.role === r) ?? []; return g.length > 0 && (
            <Group key={r} title={t(`role.${r}` as never)}>{g.map((u) => <li key={u.id}><PersonCard right={status(u.status)} onClick={u.id === me.user.id ? undefined : () => { setErr(null); setEditing(u.id); }}>{u.firstName} {u.lastName}, {u.email}</PersonCard></li>)}</Group>); })}
        {invites.data && invites.data.items.length > 0 && (
          <Group title={t('team.pending')}>{invites.data.items.map((i) => <li key={i.id}><PersonCard right={<button type="button" className="relative text-ink underline after:absolute after:-inset-3 after:content-['']" onClick={async () => { await api.del(`/users/invites/${i.id}`); await invites.reload(); }}>{t('team.revoke')}</button>}>{i.email}, {t(`role.${i.role}` as never)}</PersonCard></li>)}</Group>)}
      </ChatPage>
      {inviting && (
        <Modal title={t('team.invite')} onClose={() => setInviting(false)}>
          <form onSubmit={invite} className="flex flex-col gap-6" noValidate>
            {err && !err.details.length && <Alert>{err.message}</Alert>}
            <Field label={t('team.email')} htmlFor="ie" error={err?.fieldError('email')}><Input id="ie" type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <Field label={t('team.role')} htmlFor="ir"><Select id="ir" value={role} onChange={(e) => setRole(e.target.value as Role)}>{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}` as never)}</option>)}</Select></Field>
            <Button type="submit" size="xl" className="self-start" loading={busy} disabled={!email}>{t('common.send')}</Button>
          </form>
        </Modal>)}
      {person && (
        <Modal title={`${person.firstName} ${person.lastName}`} onClose={() => setEditing(null)}>
          <div className="flex flex-col items-start gap-6">
            {err && <Alert>{err.message}</Alert>}
            <div className="w-full"><Field label={t('team.role')} htmlFor="mr"><Select id="mr" value={person.role} onChange={(e) => void patch(person.id, { role: e.target.value })}>{ROLES.map((r) => <option key={r} value={r}>{t(`role.${r}` as never)}</option>)}</Select></Field></div>
            <Button variant="secondary" onClick={() => void patch(person.id, { status: person.status === 'DEACTIVATED' ? 'ACTIVE' : 'DEACTIVATED' })}>{t(person.status === 'DEACTIVATED' ? 'team.reactivate' : 'team.deactivate')}</Button>
          </div>
        </Modal>)}
    </AppShell>
  );
}
