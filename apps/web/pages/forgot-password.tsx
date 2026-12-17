import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { capsCls, FocusPage } from '@/components/core/FocusPage';
import { Alert, Field, Input, Spinner } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useT } from '@/lib/lang';

export default function Forgot() {
  const t = useT(); const [email, setEmail] = useState(''); const [done, setDone] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr(null);
    try { await api.post('/auth/forgot-password', { email: email.trim() }); setDone(true); } catch (x) { setErr((x as ApiError).message); } finally { setBusy(false); }
  }
  return (
    <FocusPage title={t('auth.forgot.title')} backHref="/login" small={<Link href="/login">{t('auth.login.submit')}</Link>}>
      {done ? <div className="text-center"><Alert kind="success">{t('auth.forgot.done')}</Alert></div> : (
        <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
          {err && <Alert>{err}</Alert>}
          <Field code label={t('auth.email')} htmlFor="email"><Input code id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button type="submit" className={capsCls} aria-busy={busy || undefined} disabled={busy || !email}>{busy && <Spinner small />}{t('auth.forgot.submit')}</button>
        </form>)}
    </FocusPage>
  );
}
