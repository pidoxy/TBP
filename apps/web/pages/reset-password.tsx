import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Button, Field, Input } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';

export default function Reset() {
  const t = useT(); const router = useRouter(); const [pw, setPw] = useState(''); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/reset-password', { token: router.query.token, password: pw }); await router.replace('/login?reset=1'); }
    catch (x) { setErr(x instanceof ApiError ? (x.fieldError('password') ?? x.message) : t('error.generic')); } finally { setBusy(false); }
  }
  return (
    <AuthLayout title={t('auth.reset.title')}>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {err && <Alert>{err}</Alert>}
        <Field label={t('auth.password')} htmlFor="pw" hint={t('auth.passwordHint')}><Input id="pw" type="password" autoComplete="new-password" minLength={10} required value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
        <Button type="submit" loading={busy} disabled={pw.length < 10}>{t('auth.reset.submit')}</Button>
      </form>
    </AuthLayout>
  );
}
