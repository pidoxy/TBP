import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';

export default function Forgot() {
  const t = useT(); const [email, setEmail] = useState(''); const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/forgot-password', { email: email.trim() }); setDone(true); } catch (x) { setErr((x as ApiError).message); } finally { setBusy(false); }
  }
  return (
    <AuthLayout title={t('auth.forgot.title')} footer={<Link className="underline" href="/login">{t('auth.login.title')}</Link>}>
      {done ? <Alert kind="success">{t('auth.forgot.done')}</Alert> : (
        <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
          {err && <Alert>{err}</Alert>}
          <Field label={t('auth.email')} htmlFor="email"><Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Button type="submit" loading={busy} disabled={!email}>{t('auth.forgot.submit')}</Button>
        </form>)}
    </AuthLayout>
  );
}
