import Link from 'next/link';
import { useRouter } from 'next/router';
import { useEffect, useState } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { PatientForm } from '@/components/core/PatientForm';
import { Badge, Button, Card, ErrorAlert, Input, Modal, Spinner, urgencyTone } from '@/components/core/ui';
import { api } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Page, Patient } from '@/lib/types';
import { useAsync } from '@/lib/useAsync';

export default function Patients() {
  const t = useT(); const router = useRouter(); const { me, loading: authLoading, can } = useRequireAuth();
  const [q, setQ] = useState(''); const [dq, setDq] = useState(''); const [creating, setCreating] = useState(false);
  useEffect(() => { const id = setTimeout(() => setDq(q.trim()), 250); return () => clearTimeout(id); }, [q]);
  const list = useAsync((s) => api.get<Page<Patient>>(`/patients?limit=50${dq ? `&q=${encodeURIComponent(dq)}` : ''}`, s), [dq, !!me]);
  if (authLoading || !me) return <Splash />;
  return (
    <AppShell title={t('patients.title')}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold text-slate-900">{t('patients.title')}</h1>
        {can('patients.create') && <Button onClick={() => setCreating(true)}>＋ {t('patients.new')}</Button>}
      </div>
      <Input aria-label={t('patients.search')} placeholder={t('patients.search')} value={q} onChange={(e) => setQ(e.target.value)} className="mb-4" />
      <ErrorAlert error={list.error} />
      {list.loading && !list.data ? <div className="flex justify-center py-10 text-emerald-800"><Spinner /></div> : (
        <ul className="flex flex-col gap-3">
          {list.data?.items.map((p) => (
            <li key={p.id}>
              <Link href={`/app/patients/${p.id}`} className="block">
                <Card className="flex items-center justify-between gap-3 transition hover:border-emerald-600">
                  <div><div className="font-medium text-slate-900">{p.firstName} {p.lastName}</div>
                    <div className="text-sm text-slate-500">{new Date(p.dateOfBirth).toLocaleDateString()} · {t(`patient.gender.${p.gender}` as never)}{p.phoneNumber ? ` · ${p.phoneNumber}` : ''}</div></div>
                  <div className="text-right text-sm">{p.lastConsultation ? <><div className="text-slate-500">{t('patients.lastVisit')} {new Date(p.lastConsultation.at).toLocaleDateString()}</div>{p.lastConsultation.urgencyLevel && <Badge tone={urgencyTone(p.lastConsultation.urgencyLevel)}>{t(`urgency.${p.lastConsultation.urgencyLevel}` as never)}</Badge>}</> : <span className="text-slate-400">{t('patients.noVisits')}</span>}</div>
                </Card>
              </Link>
            </li>
          ))}
          {list.data && list.data.items.length === 0 && <p className="py-10 text-center text-slate-500">{t('patients.empty')}</p>}
        </ul>
      )}
      {creating && <Modal title={t('patients.new')} onClose={() => setCreating(false)}><PatientForm onCancel={() => setCreating(false)} onSaved={(p) => { setCreating(false); void router.push(`/app/patients/${p.id}`); }} /></Modal>}
    </AppShell>
  );
}
