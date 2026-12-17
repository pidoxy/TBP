import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input, PasswordField } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';

export default function Signup() {
  const t = useT();
  const [f, setF] = useState({ orgName: '', adminFirstName: '', adminLastName: '', email: '', password: '' });
  const [err, setErr] = useState<ApiError | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/signup-org', { ...f, email: f.email.trim() }); setDone(true); }
    catch (x) { setErr(x as ApiError); } finally { setBusy(false); }
  }
  const have = <>{t('auth.signup.haveAccount')} <Link href="/login">{t('auth.login.submit')}</Link></>;
  if (done) return <AuthLayout split title={t('auth.signup.done.title')}><Alert kind="success">{t('auth.signup.done.body', { email: f.email })}</Alert></AuthLayout>;
  return (
    <AuthLayout title={t('auth.signup.title')} split sub={have} footer={have}>
      <form onSubmit={submit} className="flex flex-col gap-8" noValidate>
        {err && !err.details.length && <Alert>{err.message}</Alert>}
        <Field label={t('auth.signup.org')} htmlFor="org" error={err?.fieldError('orgName')}><Input id="org" required value={f.orgName} onChange={set('orgName')} /></Field>
        <div className="grid grid-cols-2 items-end gap-2.5">
          <Field label={t('auth.firstName')} htmlFor="fn" error={err?.fieldError('adminFirstName')}><Input id="fn" autoComplete="given-name" required value={f.adminFirstName} onChange={set('adminFirstName')} /></Field>
          <Field label={t('auth.lastName')} htmlFor="ln" error={err?.fieldError('adminLastName')}><Input id="ln" autoComplete="family-name" required value={f.adminLastName} onChange={set('adminLastName')} /></Field>
        </div>
        <Field label={t('auth.email')} htmlFor="email" error={err?.fieldError('email')}><Input id="email" type="email" autoComplete="email" required value={f.email} onChange={set('email')} /></Field>
        <PasswordField id="pw" label={t('auth.password')} hint={t('auth.passwordHint')} error={err?.fieldError('password')} showLabel={t('patient.show')} hideLabel={t('patient.hide')} autoComplete="new-password" required minLength={10} value={f.password} onChange={set('password')} />
        <Button type="submit" size="xl" className="self-start" loading={busy} disabled={Object.values(f).some((x) => !x.trim())}>{t('auth.signup.submit')}</Button>
      </form>
    </AuthLayout>
  );
}
