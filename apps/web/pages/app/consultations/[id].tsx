import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { ClinicalResult, TriageResult } from '@/components/core/results';
import { GuidedStep } from '@/components/core/GuidedStep';
import { VoiceInput, type VoiceResult } from '@/components/core/VoiceInput';
import { ReportActions } from '@/components/core/ReportActions';
import { Alert, Badge, Button, ErrorAlert, Field, Select, Spinner, Textarea } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { useT } from '@/lib/lang';
import type { Chat, Consultation, LanguageSetting, Page, Patient } from '@/lib/types';
import { useRoom } from '@/lib/useRoom';

const LANGS: LanguageSetting[] = ['EN', 'PCM', 'HA', 'YO', 'IG', 'MIXED'];
const newId = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface Pending { clientMsgId: string; text: string; manualContext: string; voice?: VoiceResult['asr'] }

export default function ConsultationPage() {
  const t = useT(); const router = useRouter(); const id = router.query.id as string | undefined;
  const { me, loading: authLoading, can } = useRequireAuth();
  const [c, setC] = useState<Consultation | null>(null); const [patient, setPatient] = useState<Patient | null>(null);
  const [chats, setChats] = useState<Chat[]>([]); const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [voiceMeta, setVoiceMeta] = useState<VoiceResult['asr'] | null>(null);
  const [text, setText] = useState(''); const [notes, setNotes] = useState(''); const [showNotes, setShowNotes] = useState(false);
  const [busy, setBusy] = useState<Pending | null>(null); const [failed, setFailed] = useState<{ p: Pending; msg: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const addChat = useCallback((chat: Chat) => setChats((prev) => {
    const i = prev.findIndex((x) => x.id === chat.id);
    const next = i >= 0 ? prev.map((x, j) => (j === i ? chat : x)) : [...prev, chat];
    return next.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }), []);

  useEffect(() => {
    if (!id || !me) return;
    let alive = true;
    (async () => {
      try {
        const cons = await api.get<Consultation>(`/consultations/${id}`);
        const [pat, msgs] = await Promise.all([api.get<Patient>(`/patients/${cons.patientId}`), api.get<Page<Chat>>(`/consultations/${id}/messages?limit=200`)]);
        if (alive) { setC(cons); setPatient(pat); setChats(msgs.items); }
      } catch (e) { if (alive) setLoadErr(e as ApiError); }
    })();
    return () => { alive = false; };
  }, [id, me]);

  const { connected } = useRoom(id, !!c && can('consultations.read.messages'), { onChat: addChat, onConsultation: (p) => setC((x) => (x ? { ...x, ...p } : x)) });
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [chats.length, busy]);

  const last = chats[chats.length - 1];
  const pendingQuestion = last && last.sender !== 'USER' && last.triageData && last.triageData.status === 'ASKING' && !busy ? last.triageData.next_question : null;
  async function send(p: Pending) {
    setBusy(p); setFailed(null);
    try {
      const r = await api.post<{ message: Chat; response: Chat }>(`/consultations/${id}/turns`, { clientMsgId: p.clientMsgId, text: p.text, manualContext: p.manualContext || null, inputType: p.voice ? 'VOICE' : 'TEXT', ...(p.voice ? { asrMeta: p.voice } : {}) });
      addChat(r.message); addChat(r.response);
    } catch (e) { setFailed({ p, msg: e instanceof ApiError ? e.message : t('consult.sendFailed') }); }
    finally { setBusy(null); }
  }
  function submit() {
    const v = text.trim(); if (!v || busy || !c || c.status === 'COMPLETED') return;
    const voice = voiceMeta ?? undefined; setText(''); setVoiceMeta(null); void send({ clientMsgId: newId(), text: v, manualContext: notes.trim(), voice });
  }
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } };

  async function changeLang(l: LanguageSetting) { if (!c) return; const u = await api.patch<Consultation>(`/consultations/${c.id}`, { languageSetting: l }); setC({ ...c, ...u }); }
  async function escalate() { if (!c) return; setC({ ...c, ...(await api.post<Consultation>(`/consultations/${c.id}/escalate`)) }); }
  async function complete() { if (!c) return; setC({ ...c, ...(await api.post<Consultation>(`/consultations/${c.id}/complete`)) }); }

  if (authLoading || !me) return <Splash />;
  const done = c?.status === 'COMPLETED';
  return (
    <AppShell title={patient ? `${patient.firstName} ${patient.lastName}` : t('nav.consultations')}>
      <ErrorAlert error={loadErr} />
      {!c || !patient ? (!loadErr && <div className="flex justify-center py-10 text-emerald-800"><Spinner /></div>) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1"><Link href={`/app/patients/${patient.id}`} className="text-xl font-semibold text-slate-900 hover:underline">{patient.firstName} {patient.lastName}</Link>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Badge tone="blue">{t(`consult.mode.${c.mode}` as never)}</Badge><Badge tone={c.status === 'ESCALATED' ? 'red' : c.status === 'COMPLETED' ? 'slate' : 'green'}>{t(`consult.status.${c.status}` as never)}</Badge>
                {can('consultations.read.messages') && <span className={connected ? 'text-emerald-700' : 'text-amber-700'}>● {t(connected ? 'consult.live' : 'consult.offline')}</span>}</div></div>
            {!done && can('consultations.read.messages') && <div className="w-44"><Field label={t('consult.language')} htmlFor="cl"><Select id="cl" value={c.languageSetting} onChange={(e) => void changeLang(e.target.value as LanguageSetting)}>{LANGS.map((l) => <option key={l} value={l}>{t(`lang.${l}` as never)}</option>)}</Select></Field></div>}
            {!done && can('consultations.escalate') && c.status === 'ACTIVE' && <Button variant="secondary" onClick={() => void escalate()}>{t('consult.escalate')}</Button>}
            {!done && can('consultations.read.messages') && <Button variant="ghost" onClick={() => void complete()}>{t('consult.complete')}</Button>}
          </div>
          {can('reports.generate') && can('consultations.read.messages') && <ReportActions consultationId={c.id} />}
          {c.status === 'ESCALATED' && <Alert kind="warning">{t('consult.escalated')}</Alert>}
          {done && <Alert kind="info">{t('consult.completed')}</Alert>}

          <div aria-live="polite" className="flex flex-col gap-3">
            {chats.map((m) => <Bubble key={m.id} m={m} />)}
            {busy && <><div className="ml-auto max-w-[85%] rounded-2xl bg-emerald-800 px-4 py-2 text-white">{busy.text}</div><div className="flex items-center gap-2 text-slate-500"><Spinner small /> {t('common.loading')}</div></>}
            {failed && <Alert>{failed.msg} <button className="ml-2 font-semibold underline" onClick={() => void send(failed.p)}>{t('common.retry')}</button></Alert>}
            <div ref={endRef} />
          </div>

          {!done && can('consultations.read.messages') && (
            <div className="sticky bottom-0 -mx-4 border-t border-slate-200 bg-slate-50/95 px-4 py-3 backdrop-blur">
              {showNotes && <div className="mb-2"><Field label={t('consult.notes')} hint={t('consult.notesHint')} htmlFor="notes"><Textarea id="notes" className="min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field></div>}
              {pendingQuestion && <GuidedStep question={pendingQuestion} busy={!!busy} onAnswer={(a) => void send({ clientMsgId: newId(), text: a, manualContext: notes.trim() })} />}
              {voiceMeta && <p className="mb-1 text-sm font-medium text-amber-800" role="status">🎤 {t('voice.review')}</p>}
              <div className="mb-2"><VoiceInput consultationId={c.id} disabled={!!busy} onTranscript={(r) => { setText((x) => (x.trim() ? `${x.trim()} ${r.transcript}` : r.transcript)); setVoiceMeta(r.asr); }} /></div>
              <div className="flex items-end gap-2">
                <Textarea aria-label={t('consult.placeholder')} placeholder={t('consult.placeholder')} className="min-h-12 flex-1" rows={2} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
                <Button onClick={submit} disabled={!text.trim() || !!busy}>{t('common.send')}</Button>
              </div>
              <button className="mt-1 text-sm text-slate-600 underline" onClick={() => setShowNotes((s) => !s)}>{t('consult.notes')}</button>
            </div>)}
        </div>)}
    </AppShell>
  );
}

function Bubble({ m }: { m: Chat }) {
  const t = useT();
  if (m.sender === 'USER') return <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-2xl bg-emerald-800 px-4 py-2 text-white">{m.userMessage}{m.manualContext && <div className="mt-1 border-t border-white/30 pt-1 text-sm opacity-80">{m.manualContext}</div>}{m.inputType === 'VOICE' && <div className="mt-1 text-xs opacity-75">🎤 {t('voice.via')}{m.asrProvider ? ` ${m.asrProvider}` : ''}{m.asrLatencyMs ? ` · ${(m.asrLatencyMs / 1000).toFixed(1)}s` : ''}{m.asrFallbackUsed ? ` · ${t('voice.fallback')}` : ''}</div>}</div>;
  const td = m.triageData;
  if (td && td.status === 'ASKING') return <div className="max-w-[85%] rounded-2xl border border-slate-200 bg-white px-4 py-2 text-slate-900"><span className="mr-2 text-xs font-semibold uppercase text-slate-500">{t('result.question')}</span>{td.next_question}</div>;
  if (td && td.status === 'COMPLETE') return <TriageResult r={td.result} chat={m} />;
  if (m.clinicalData) return <ClinicalResult r={m.clinicalData} chat={m} />;
  return null;
}
