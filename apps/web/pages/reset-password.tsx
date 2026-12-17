import { useRouter } from 'next/router';
import { useState, type FormEvent } from 'react';
import { capsCls, FocusPage } from '@/components/core/FocusPage';
import { Alert, PasswordField, Spinner } from '@/components/core/ui';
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
    <FocusPage title={t('auth.reset.title')} backHref="/login">
      <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
        {err && <Alert>{err}</Alert>}
        <PasswordField code id="pw" label={t('auth.password')} hint={t('auth.passwordHint')} showLabel={t('patient.show')} hideLabel={t('patient.hide')} autoComplete="new-password" minLength={10} required value={pw} onChange={(e) => setPw(e.target.value)} />
        <button type="submit" className={capsCls} aria-busy={busy || undefined} disabled={busy || pw.length < 10}>{busy && <Spinner small />}{t('auth.reset.submit')}</button>
      </form>
    </FocusPage>
  );
}
