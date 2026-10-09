import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/i18n';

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
  if (done) return <AuthLayout title={t('auth.signup.done.title')}><Alert kind="success">{t('auth.signup.done.body', { email: f.email })}</Alert></AuthLayout>;
  return (
    <AuthLayout title={t('auth.signup.title')} footer={<Link className="underline" href="/login">{t('auth.login.title')}</Link>}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {err && !err.details.length && <Alert>{err.message}</Alert>}
        <Field label={t('auth.signup.org')} htmlFor="org" error={err?.fieldError('orgName')}><Input id="org" required value={f.orgName} onChange={set('orgName')} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('auth.firstName')} htmlFor="fn" error={err?.fieldError('adminFirstName')}><Input id="fn" autoComplete="given-name" required value={f.adminFirstName} onChange={set('adminFirstName')} /></Field>
          <Field label={t('auth.lastName')} htmlFor="ln" error={err?.fieldError('adminLastName')}><Input id="ln" autoComplete="family-name" required value={f.adminLastName} onChange={set('adminLastName')} /></Field>
        </div>
        <Field label={t('auth.email')} htmlFor="email" error={err?.fieldError('email')}><Input id="email" type="email" autoComplete="email" required value={f.email} onChange={set('email')} /></Field>
        <Field label={t('auth.password')} htmlFor="pw" hint={t('auth.passwordHint')} error={err?.fieldError('password')}><Input id="pw" type="password" autoComplete="new-password" required minLength={10} value={f.password} onChange={set('password')} /></Field>
        <Button type="submit" loading={busy}>{t('auth.signup.submit')}</Button>
      </form>
    </AuthLayout>
  );
}
