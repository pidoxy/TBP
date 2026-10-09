import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { AuthLayout } from '@/components/core/AppShell';
import { Alert, Spinner } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/lang';

export default function VerifyEmail() {
  const t = useT(); const router = useRouter();
  const [state, setState] = useState<'working' | 'ok' | 'fail'>('working');
  useEffect(() => {
    if (!router.isReady) return;
    const token = router.query.token;
    if (typeof token !== 'string') { setState('fail'); return; }
    api.post('/auth/verify-email', { token }).then(() => setState('ok'), () => setState('fail'));
  }, [router.isReady, router.query.token]);
  return (
    <AuthLayout title={state === 'working' ? t('auth.verify.title') : t('auth.verify.heading')}>
      {state === 'working' && <div className="flex justify-center py-4"><Spinner /></div>}
      {state === 'ok' && <><Alert kind="success">{t('auth.verify.ok')}</Alert><Link className="mt-4 inline-block text-emerald-800 underline" href="/login">{t('auth.login.title')}</Link></>}
      {state === 'fail' && <Alert>{t('auth.verify.fail')}</Alert>}
    </AuthLayout>
  );
}
