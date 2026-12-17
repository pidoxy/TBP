import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { capsCls, FocusPage } from '@/components/core/FocusPage';
import { SuccessMark } from '@/components/core/icons';
import { Spinner } from '@/components/core/ui';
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
    <FocusPage title={state === 'working' ? t('auth.verify.title') : t('auth.verify.heading')} backHref="/login" mark={state === 'ok' ? <SuccessMark className="h-auto w-[132px] sm:w-[164px]" /> : undefined}
      text={state === 'working' ? undefined : <p role={state === 'ok' ? 'status' : 'alert'}>{t(state === 'ok' ? 'auth.verify.ok' : 'auth.verify.fail')}</p>}>
      {state === 'working' ? <div className="flex justify-center py-4 text-brand-800"><Spinner /></div> : <Link className={capsCls} href="/login">{t('auth.login.submit')}</Link>}
    </FocusPage>
  );
}
