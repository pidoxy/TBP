import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, MoreVertical, TriangleAlert, WifiOff } from 'lucide-react';
import { DraftBanner, Splash } from '@/components/core/AppShell';
import { Composer } from '@/components/core/Composer';
import { GuidedStep } from '@/components/core/GuidedStep';
import { ReportActions } from '@/components/core/ReportActions';
import { ClinicalResult, TriageResult } from '@/components/core/results';
import { Alert, Button, ErrorAlert, Field, Modal, Select, Spinner } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { languageOptions } from '@/lib/languages';
import { useT } from '@/lib/lang';
import type { Chat, Consultation, LanguageSetting, Page, Patient } from '@/lib/types';
import { useRoom } from '@/lib/useRoom';
import { speech } from '@/lib/speechClient';
import { readAutoplay, writeAutoplay } from '@/lib/autoplay';
import type { VoiceResult } from '@/components/core/VoiceInput';

const newId = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const ageLabel = (dob: string) => { const d = new Date(dob); const n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n.getMonth() < d.getMonth() || (n.getMonth() === d.getMonth() && n.getDate() < d.getDate())) a--; return `${Math.max(0, a)} y`; };

interface Pending { clientMsgId: string; text: string; manualContext: string; voice?: VoiceResult['asr'] }

export default function ConsultationPage() {
  const t = useT(); const router = useRouter(); const id = router.query.id as string | undefined;
  const { me, loading: authLoading, can } = useRequireAuth();
  const [c, setC] = useState<Consultation | null>(null); const [patient, setPatient] = useState<Patient | null>(null);
  const [chats, setChats] = useState<Chat[]>([]); const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [notes, setNotes] = useState(''); const [menu, setMenu] = useState(false); const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState<Pending | null>(null); const [failed, setFailed] = useState<{ p: Pending; msg: string } | null>(null); const [slow, setSlow] = useState(false);
  const thread = useRef<HTMLDivElement>(null);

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

  // Optional read-aloud (FR-LANG-04): off by default, a per-device choice. Only results that arrive live are spoken, each at most once;
  // results already on the page when it opened are never replayed. A browser that blocks audio without a tap just shows the Listen button's error.
  const [autoplay, setAutoplay] = useState(false); const loadedIds = useRef<Set<string> | null>(null); const spoken = useRef<Set<string>>(new Set());
  useEffect(() => { setAutoplay(readAutoplay()); }, []);
  useEffect(() => { if (c && loadedIds.current === null) loadedIds.current = new Set(chats.map((m) => m.id)); }, [c, chats]);
  useEffect(() => {
    const m = chats[chats.length - 1];
    if (!autoplay || !m || m.sender === 'USER' || !loadedIds.current || loadedIds.current.has(m.id) || spoken.current.has(m.id)) return;
    const td = m.triageData as { status?: string; result?: { triage_recommendation?: { spoken_text?: string } } } | null;
    if (td?.status !== 'COMPLETE' || !td.result?.triage_recommendation?.spoken_text) return;
    spoken.current.add(m.id); void speech().play(m.id, t('speech.failed'));
  }, [chats, autoplay, t]);

  const { connected, paused } = useRoom(id, !!c && can('consultations.read.messages'), { onChat: addChat, onConsultation: (p) => setC((x) => (x ? { ...x, ...p } : x)) });

  // A new result scrolls its top edge to 12 px below the header (so it is never under the composer); anything else scrolls to the end.
  const last = chats[chats.length - 1];
  useEffect(() => {
    const el = thread.current; if (!el) return;
    const isResult = !busy && last && last.sender !== 'USER' && ((last.triageData && last.triageData.status === 'COMPLETE') || last.clinicalData);
    if (isResult) document.getElementById(`msg-${last.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [chats.length, busy, last]);
  useEffect(() => { if (!busy) { setSlow(false); return; } const h = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(h); }, [busy]);

  const pendingQuestion = last && last.sender !== 'USER' && last.triageData && last.triageData.status === 'ASKING' && !busy ? last.triageData.next_question : null;
  const questionNo = chats.filter((m) => m.sender !== 'USER' && m.triageData?.status === 'ASKING').length;

  async function send(p: Pending) {
    setBusy(p); setFailed(null);
    try {
      const r = await api.post<{ message: Chat; response: Chat }>(`/consultations/${id}/turns`, { clientMsgId: p.clientMsgId, text: p.text, manualContext: p.manualContext || null, inputType: p.voice ? 'VOICE' : 'TEXT', ...(p.voice ? { asrMeta: p.voice } : {}) });
      addChat(r.message); addChat(r.response);
    } catch (e) { setFailed({ p, msg: e instanceof ApiError ? e.message : t('consult.sendFailed') }); }
    finally { setBusy(null); }
  }
  async function changeLang(l: LanguageSetting) { if (!c) return; const u = await api.patch<Consultation>(`/consultations/${c.id}`, { languageSetting: l }); setC({ ...c, ...u }); }
  async function escalate() { if (!c) return; setC({ ...c, ...(await api.post<Consultation>(`/consultations/${c.id}/escalate`)) }); setMenu(false); }
  async function complete() { if (!c) return; setC({ ...c, ...(await api.post<Consultation>(`/consultations/${c.id}/complete`)) }); setConfirmEnd(false); setMenu(false); }

  if (authLoading || !me) return <Splash />;
  const done = c?.status === 'COMPLETED'; const canChat = can('consultations.read.messages');
  const meta = c && patient ? `${ageLabel(patient.dateOfBirth)} · ${patient.gender === 'FEMALE' ? 'F' : patient.gender === 'MALE' ? 'M' : '—'} · ${t(`consult.mode.${c.mode}` as never)} · ${t(`lang.${c.languageSetting}` as never)}` : '';
  return (
    <div className="flex h-dvh flex-col bg-canvas text-ink">
      <Head><title>{`${patient ? `${patient.firstName} ${patient.lastName}` : t('nav.consultations')} · ${t('app.name')}`}</title><meta name="viewport" content="width=device-width, initial-scale=1" /></Head>
      <header className="z-20 flex h-14 shrink-0 items-center gap-1 border-b border-line bg-surface px-1.5">
        <Link href={patient ? `/app/patients/${patient.id}` : '/app'} aria-label={t('common.back')} className="grid h-12 w-12 place-items-center rounded-md text-ink hover:bg-canvas"><ChevronLeft size={26} aria-hidden="true" /></Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5"><span className="truncate text-[17px] font-bold leading-tight">{patient ? `${patient.firstName} ${patient.lastName}` : '…'}</span>{c && canChat && <span aria-label={t(connected ? 'consult.live' : paused ? 'consult.paused' : 'consult.offline')} className={`h-2 w-2 shrink-0 rounded-full ${connected ? 'bg-ok-line' : paused ? 'bg-line-strong' : 'bg-refer'}`} />}</div>
          <div className="truncate text-[13px] leading-tight text-muted">{meta}</div>
        </div>
        {patient?.allergies && <span className="hidden max-w-[7.5rem] shrink-0 items-center gap-1 truncate rounded-full bg-act-tint px-2.5 py-1 text-[13px] font-bold text-act-fg min-[360px]:inline-flex"><TriangleAlert size={13} aria-hidden="true" /><span className="truncate">{patient.allergies}</span></span>}
        <button type="button" onClick={() => setMenu(true)} aria-label={t('consult.menu')} className="grid h-12 w-12 place-items-center rounded-md text-ink hover:bg-canvas"><MoreVertical size={22} aria-hidden="true" /></button>
      </header>
      <DraftBanner />
      {c && canChat && !connected && !paused && <div role="status" className="flex shrink-0 items-center gap-2 bg-info-bg px-4 py-2 text-sm font-medium text-info-fg"><WifiOff size={16} aria-hidden="true" />{t('consult.offline')}</div>}
      {c?.status === 'ESCALATED' && <div role="status" className="flex shrink-0 items-center gap-2 bg-refer-tint px-4 py-2 text-sm font-semibold text-refer-fg"><TriangleAlert size={16} aria-hidden="true" />{t('consult.escalated')}</div>}

      <ErrorAlert error={loadErr} />
      {!c || !patient ? (!loadErr && <div className="flex flex-1 items-center justify-center text-brand-800"><Spinner /></div>) : (
        <>
          <div ref={thread} className="flex-1 overflow-y-auto"><div aria-live="polite" className="mx-auto flex min-h-full w-full max-w-2xl flex-col gap-3 px-3 py-3">
            {chats.length === 0 && !busy && (
              <div className="m-auto flex max-w-xs flex-col items-center gap-2 py-8 text-center">
                <h1 className="text-2xl font-extrabold">{t('consult.introTitle')}</h1>
                <p className="text-lg text-ink-2">{t('consult.introBody')}</p>
                <p className="mt-2 text-sm text-muted">{t('consult.audioNote')}</p>
              </div>)}
            {chats.map((m) => <Bubble key={m.id} m={m} />)}
            {busy && (
              <>
                <div className="ml-auto max-w-[85%] rounded-[20px_16px_4px_20px] bg-brand-800 px-4 py-2 text-white">{busy.text}</div>
                <div role="status" className="max-w-[90%] self-start rounded-[20px] border border-line bg-surface px-4 py-3">
                  <div className="flex items-center gap-2.5 text-[15px] font-semibold"><span className="flex gap-1" aria-hidden="true">{[0, 0.2, 0.4].map((d) => <span key={d} style={{ animation: `acdot 1.2s ${d}s infinite` }} className="h-[7px] w-[7px] rounded-full bg-brand-800" />)}</span>{t('consult.thinking')}</div>
                  {slow && <p className="mt-1 text-sm text-ink-2">{t('consult.stillWorking')}</p>}
                </div>
              </>)}
            {failed && (
              <div role="alert" className="self-end rounded-md border border-act/40 bg-act-tint px-3 py-2 text-[15px] text-act-fg">
                <b>{t('consult.notSent')}</b> — {failed.msg}
                <Button size="sm" variant="secondary" className="ml-2" onClick={() => void send(failed.p)}>{t('common.retry')}</Button>
              </div>)}
            <div aria-hidden="true" className="h-[120px] shrink-0" />
          </div></div>

          <footer className="z-10 shrink-0 border-t border-line bg-surface shadow-[0_-4px_14px_rgba(35,33,54,.08)]"><div className="mx-auto w-full max-w-2xl">
            {done ? (
              <div className="flex flex-col gap-2 p-3"><Alert kind="info">{t('consult.completed')}</Alert>{can('reports.generate') && canChat && <ReportActions consultationId={c.id} />}</div>
            ) : canChat ? (
              <>
                {pendingQuestion && <GuidedStep question={pendingQuestion} number={questionNo} busy={!!busy} onAnswer={(a) => void send({ clientMsgId: newId(), text: a, manualContext: notes.trim() })} />}
                <Composer consultationId={c.id} disabled={!!busy} notes={notes} onNotes={setNotes} onSend={(text, voice) => void send({ clientMsgId: newId(), text, manualContext: notes.trim(), voice })} />
              </>
            ) : null}
          </div></footer>

          {menu && (
            <Modal title={t('consult.menu')} onClose={() => setMenu(false)}>
              <div className="flex flex-col gap-4">
                <Link href={`/app/patients/${patient.id}`} className="inline-flex min-h-12 items-center rounded-md border-[1.5px] border-line-strong px-4 font-semibold text-brand-800">{t('consult.patientRecord')}</Link>
                {!done && canChat && <Field label={t('consult.language')} htmlFor="cl"><Select id="cl" value={c.languageSetting} onChange={(e) => void changeLang(e.target.value as LanguageSetting)}>{languageOptions(c.languageSetting).map((l) => <option key={l} value={l}>{t(`lang.${l}` as never)}</option>)}</Select></Field>}
                {canChat && c.mode === 'TRIAGE' && (
                  <label className="flex min-h-12 items-center gap-3 text-base font-semibold"><input type="checkbox" className="h-5 w-5 accent-brand-800" checked={autoplay} onChange={(e) => { setAutoplay(e.target.checked); writeAutoplay(e.target.checked); if (!e.target.checked) speech().stop(); }} />{t('consult.autoplay')}</label>)}
                {can('reports.generate') && canChat && <ReportActions consultationId={c.id} />}
                {!done && can('consultations.escalate') && c.status === 'ACTIVE' && <Button variant="secondary" onClick={() => void escalate()}>{t('consult.escalate')}</Button>}
                {!done && canChat && <Button variant="ghost" onClick={() => { setMenu(false); setConfirmEnd(true); }}>{t('consult.complete')}</Button>}
              </div>
            </Modal>)}
          {confirmEnd && (
            <Modal title={t('consult.endConfirmTitle')} onClose={() => setConfirmEnd(false)}>
              <div role="alertdialog" aria-label={t('consult.endConfirmTitle')} className="flex flex-col gap-4"><p className="text-base text-ink-2">{t('consult.endConfirmBody')}</p>
                <div className="flex gap-2"><Button variant="secondary" className="flex-1" onClick={() => setConfirmEnd(false)}>{t('consult.keepOpen')}</Button><Button className="flex-1" onClick={() => void complete()}>{t('consult.end')}</Button></div></div>
            </Modal>)}
        </>)}
    </div>
  );
}

function Bubble({ m }: { m: Chat }) {
  const t = useT();
  if (m.sender === 'USER') return (
    <div className="ml-auto max-w-[85%] whitespace-pre-wrap rounded-[20px_16px_4px_20px] bg-brand-800 px-4 py-2 text-[17px] leading-snug text-white">
      {m.userMessage}
      {m.manualContext && <div className="mt-1 border-t border-white/30 pt-1 text-sm opacity-90">{m.manualContext}</div>}
      {m.inputType === 'VOICE' && <div className="mt-1 text-[13px] opacity-90">{t('voice.via')}{m.asrProvider ? ` ${m.asrProvider}` : ''}{m.asrLatencyMs ? ` · ${(m.asrLatencyMs / 1000).toFixed(1)} s` : ''}{m.asrFallbackUsed ? ` · ${t('voice.fallback')}` : ''}</div>}
    </div>);
  const td = m.triageData;
  if (td && td.status === 'ASKING') return <div className="max-w-[88%] self-start rounded-[14px] border border-line bg-surface px-3 py-2 text-[15px] font-medium leading-snug text-ink-2">{td.next_question}</div>;
  if (td && td.status === 'COMPLETE') return <div id={`msg-${m.id}`} className="scroll-mt-3"><TriageResult r={td.result} chat={m} /></div>;
  if (m.clinicalData) return <div id={`msg-${m.id}`} className="scroll-mt-3"><ClinicalResult r={m.clinicalData} chat={m} /></div>;
  return null;
}
