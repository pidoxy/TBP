import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

export default function AcceptInvite() {
  const t = useT(); const router = useRouter(); const { reload } = useAuth();
  const [f, setF] = useState({ firstName: '', lastName: '', password: '' }); const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/accept-invite', { token: router.query.token, ...f }); await reload(); await router.replace('/app'); }
    catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  return (
    <AuthLayout title={t('auth.invite.title')}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {err && <Alert>{err.code === 'VALIDATION_FAILED' && !err.details.length ? t('auth.invite.invalid') : err.fieldError('password') ?? err.message}</Alert>}
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('auth.firstName')} htmlFor="fn"><Input id="fn" required value={f.firstName} onChange={set('firstName')} /></Field>
          <Field label={t('auth.lastName')} htmlFor="ln"><Input id="ln" required value={f.lastName} onChange={set('lastName')} /></Field>
        </div>
        <Field label={t('auth.password')} htmlFor="pw" hint={t('auth.passwordHint')}><Input id="pw" type="password" autoComplete="new-password" minLength={10} required value={f.password} onChange={set('password')} /></Field>
        <Button type="submit" loading={busy} disabled={!f.firstName || !f.lastName || f.password.length < 10}>{t('auth.invite.submit')}</Button>
      </form>
    </AuthLayout>
  );
}
