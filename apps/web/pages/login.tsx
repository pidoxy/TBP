import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input, PasswordField } from '@/components/core/ui';
import { ApiError } from '@/lib/api';
import { safeNext, useAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';

export default function Login() {
  const t = useT(); const router = useRouter(); const { me, loading, signIn } = useAuth();
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const next = safeNext(router.query.next);

  useEffect(() => { if (!loading && me) void router.replace(next); }, [loading, me, next, router]);

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError(null);
    try { await signIn(email.trim(), password); await router.replace(next); }
    catch (err) { setError(err instanceof ApiError ? err.message : t('error.generic')); }
    finally { setBusy(false); }
  }
  return (
    <AuthLayout title={t('auth.login.title')} footer={<>{t('auth.login.noAccount')} <Link href="/signup">{t('auth.login.signup')}</Link></>}>
      <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
        {router.query.reset && <Alert kind="success">{t('auth.reset.ok')}</Alert>}
        {router.query.verified && <Alert kind="success">{t('auth.verify.ok')}</Alert>}
        {error && <Alert>{error}</Alert>}
        <Field label={t('auth.email')} htmlFor="email"><Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <PasswordField id="password" label={t('auth.password')} showLabel={t('patient.show')} hideLabel={t('patient.hide')} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button type="submit" size="xl" className="w-full" loading={busy} disabled={!email || !password}>{t('auth.login.submit')}</Button>
        <Link className="-my-3 inline-flex min-h-11 items-center self-center text-base font-medium text-ink underline underline-offset-2" href="/forgot-password">{t('auth.login.forgot')}</Link>
      </form>
    </AuthLayout>
  );
}
