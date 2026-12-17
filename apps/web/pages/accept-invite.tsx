import Link from 'next/link';
import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input, PasswordField } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';

export default function AcceptInvite() {
  const t = useT(); const router = useRouter(); const { reload } = useAuth();
  const [f, setF] = useState({ firstName: '', lastName: '', password: '' }); const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/accept-invite', { token: router.query.token, ...f }); await reload(); await router.replace('/app'); }
    catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  const have = <>{t('auth.signup.haveAccount')} <Link href="/login">{t('auth.login.submit')}</Link></>;
  return (
    <AuthLayout split title={t('auth.invite.title')} sub={have} footer={have}>
      <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
        {err && <Alert>{err.code === 'VALIDATION_FAILED' && !err.details.length ? t('auth.invite.invalid') : err.fieldError('password') ?? err.message}</Alert>}
        <div className="grid grid-cols-2 items-end gap-2.5">
          <Field label={t('auth.firstName')} htmlFor="fn"><Input id="fn" required value={f.firstName} onChange={set('firstName')} /></Field>
          <Field label={t('auth.lastName')} htmlFor="ln"><Input id="ln" required value={f.lastName} onChange={set('lastName')} /></Field>
        </div>
        <PasswordField id="pw" label={t('auth.password')} hint={t('auth.passwordHint')} showLabel={t('patient.show')} hideLabel={t('patient.hide')} autoComplete="new-password" minLength={10} required value={f.password} onChange={set('password')} />
        <Button type="submit" size="xl" className="self-start" loading={busy} disabled={!f.firstName || !f.lastName || f.password.length < 10}>{t('auth.invite.submit')}</Button>
      </form>
    </AuthLayout>
  );
}
