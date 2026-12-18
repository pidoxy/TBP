import Link from 'next/link';
import { useRouter } from 'next/router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FileText } from 'lucide-react';
import { AppShell, Splash } from '@/components/core/AppShell';
import { barCls, ChatPage, PersonCard, RightText } from '@/components/core/chat';
import { Composer, Listening, StartCards } from '@/components/core/Composer';
import { GuidedStep } from '@/components/core/GuidedStep';
import { PersonIcon } from '@/components/core/icons';
import { menuRow, ReportActions } from '@/components/core/ReportActions';
import { ClinicalResult, TriageResult } from '@/components/core/results';
import { SpeakButton } from '@/components/core/SpeakButton';
import { isResult, SummaryPanel } from '@/components/core/SummaryPanel';
import { UrgencyWord } from '@/components/core/UrgencyBadge';
import { Button, ErrorAlert, Field, Modal, pillCls, Select, Spinner, Textarea } from '@/components/core/ui';
import { api, ApiError } from '@/lib/api';
import { useRequireAuth } from '@/lib/auth';
import { languageOptions } from '@/lib/languages';
import { useT } from '@/lib/lang';
import type { Chat, Consultation, DocumentRow, LanguageSetting, Page, Patient } from '@/lib/types';
import { takeDraft } from '@/lib/draft';
import { useRoom } from '@/lib/useRoom';
import { speech } from '@/lib/speechClient';
import { readAutoplay, writeAutoplay } from '@/lib/autoplay';
import { useVoiceRecorder, type VoiceResult } from '@/components/core/VoiceInput';

const newId = () => `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

interface Pending { clientMsgId: string; text: string; manualContext: string; voice?: VoiceResult['asr'] }

export default function ConsultationPage() {
  const t = useT(); const router = useRouter(); const id = router.query.id as string | undefined;
  const { me, loading: authLoading, can } = useRequireAuth();
  const [c, setC] = useState<Consultation | null>(null); const [patient, setPatient] = useState<Patient | null>(null);
  const [chats, setChats] = useState<Chat[]>([]); const [loadErr, setLoadErr] = useState<ApiError | null>(null);
  const [notes, setNotes] = useState(''); const [menu, setMenu] = useState(false); const [confirmEnd, setConfirmEnd] = useState(false);
  const [busy, setBusy] = useState<Pending | null>(null); const [failed, setFailed] = useState<{ p: Pending; msg: string } | null>(null); const [slow, setSlow] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  // What is being written. The recorder lives here so the whole page can show that AidCare is listening.
  const [text, setText] = useState(''); useEffect(() => { const d = takeDraft(); if (d) setText(d); }, []); const [voice, setVoice] = useState<VoiceResult['asr'] | null>(null);
  const v = useVoiceRecorder(id ?? '', (r) => { setText((x) => (x.trim() && !voice ? `${x.trim()} ${r.transcript}` : r.transcript)); setVoice(r.asr); });

  // Files added here go to the patient record and are read for the next assessment (FR-PAT documents).
  const [files, setFiles] = useState<DocumentRow[]>([]); const [uploading, setUploading] = useState(false); const [upErr, setUpErr] = useState<string | null>(null);
  const reading = files.some((f) => f.status === 'QUEUED' || f.status === 'PROCESSING');
  useEffect(() => {
    if (!reading || !c) return;
    const h = setInterval(() => void api.get<{ items: DocumentRow[] }>(`/patients/${c.patientId}/documents`).then((r) => setFiles((cur) => cur.map((f) => r.items.find((x) => x.id === f.id) ?? f)), () => undefined), 2000);
    return () => clearInterval(h);
  }, [reading, c]);
  async function addFile(file: File) {
    if (!c) return; setUploading(true); setUpErr(null);
    try { const fd = new FormData(); fd.set('file', file); const d = await api.upload<{ documentId: string; status: DocumentRow['status'] }>(`/patients/${c.patientId}/documents`, fd); setFiles((x) => [...x, { id: d.documentId, status: d.status, originalFilename: file.name, mimeType: file.type, sizeBytes: file.size, hasText: false, uploadedAt: new Date().toISOString() }]); }
    catch (e) { setUpErr(e instanceof ApiError ? e.message : t('start.uploadFailed')); } finally { setUploading(false); }
  }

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

  const { connected, paused, participants, typingUserIds, setTyping } = useRoom(id, !!c && can('consultations.read.messages'), { onChat: addChat, onConsultation: (p) => setC((x) => (x ? { ...x, ...p } : x)) });

  // A new result scrolls its top edge into view (never under the message bar); anything else scrolls to the end.
  const last = chats[chats.length - 1];
  useEffect(() => {
    if (!last && !busy) return;
    if (!busy && last && isResult(last)) document.getElementById(`msg-${last.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chats.length, busy, last]);
  useEffect(() => { if (!busy) { setSlow(false); return; } const h = setTimeout(() => setSlow(true), 8000); return () => clearTimeout(h); }, [busy]);
  // Tell the shared room this person is typing while there is draft text; auto-stops after a short pause or on send.
  useEffect(() => {
    if (!can('consultations.read.messages') || !text.trim()) { setTyping(false); return; }
    setTyping(true);
    const h = setTimeout(() => setTyping(false), 3000);
    return () => clearTimeout(h);
  }, [text, setTyping]);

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
  const name = patient ? `${patient.firstName} ${patient.lastName}` : '';
  const upload = can('documents.upload') ? (f: File) => void addFile(f) : undefined;
  const listening = v.phase === 'recording'; const empty = chats.length === 0 && !busy && !failed;
  const result = [...chats].reverse().find(isResult);
  if (!c || !patient) return <AppShell title={t('nav.consultations')}>{loadErr ? <div className="p-6"><ErrorAlert error={loadErr} /></div> : <div className="flex flex-1 items-center justify-center text-brand-800"><Spinner /></div>}</AppShell>;

  const sendText = (s: string, asr?: VoiceResult['asr']) => { setText(''); setVoice(null); void send({ clientMsgId: newId(), text: s, manualContext: notes.trim(), voice: asr }); };
  const composer = (float: boolean) => (
    <>
      {(files.length > 0 || upErr) && !listening && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {files.map((f) => <FileChip key={f.id} name={f.originalFilename} sub={t(`doc.status.${f.status}` as never)} />)}
          {upErr && <p role="alert" className="text-sm text-error">{upErr}</p>}
        </div>)}
      <Composer float={float} v={v} text={text} setText={setText} voice={voice} clearVoice={() => { setVoice(null); setText(''); }} disabled={!!busy} onFile={upload} uploading={uploading} onSend={sendText} />
    </>);
  const pills = (
    <>
      {result?.triageData?.status === 'COMPLETE' && <SpeakButton messageId={result.id} />}
      <button type="button" onClick={() => setMenu(true)} className={pillCls(true)}>{t('consult.menu')}</button>
    </>);
  const others = participants.filter((p) => p.userId !== me.user.id);
  const someoneTyping = typingUserIds.some((pid) => pid !== me.user.id);
  const urgency = result?.triageData ? result.urgencyLevel : null;
  const right = urgency ? <RightText label={t('consult.urgency')}><UrgencyWord urgency={urgency} /></RightText> : <RightText label={t('patients.person')}><Link href={`/app/patients/${patient.id}`}>{name}</Link></RightText>;
  // The complaint sits full width above the answer and the Summary, as drawn; the rest of the talk follows in the answer column.
  const firstIsUser = chats[0]?.sender === 'USER'; const rest = (firstIsUser ? chats.slice(1) : chats).filter((m) => !(pendingQuestion && m === last));
  const opening = firstIsUser ? <Turn m={chats[0]!} /> : busy || failed ? <PersonCard>{(busy ?? failed!.p).text}</PersonCard> : null;
  return (
    <AppShell title={name}>
      <h1 className="sr-only">{empty ? t('consult.introTitle') : name}</h1>
      {canChat && !connected && !paused && <p role="status" className="shrink-0 px-4 py-1.5 text-center text-sm text-muted">{t('consult.offline')}</p>}
      {c.status === 'ESCALATED' && <p role="status" className="shrink-0 px-4 py-1.5 text-center text-sm text-ink">{t('consult.escalated')}</p>}
      {canChat && others.length > 0 && <p role="status" className="shrink-0 px-4 py-1 text-center text-xs text-muted">{others.length === 1 ? t('consult.present1') : t('consult.presentN', { n: others.length })}{someoneTyping ? ` · ${t('consult.typing')}` : ''}</p>}
      {listening ? (
        <div className="flex flex-1 flex-col items-center justify-center pb-16"><Listening secs={v.secs} />{composer(false)}</div>
      ) : empty && canChat && !done ? (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-10 sm:px-8">
          <div className="flex items-center gap-3 pt-4 xl:pt-6"><button type="button" onClick={() => setMenu(true)} className={pillCls(true)}>{t('consult.menu')}</button><div className="ml-auto text-base">{right}</div></div>
          <div className="m-auto flex w-full max-w-[676px] flex-col items-center gap-4 py-8"><StartCards onSpeak={() => void v.start()} onFile={upload} disabled={uploading} /><div className="w-full">{composer(true)}</div></div>
        </div>
      ) : (
        <ChatPage pills={pills} right={right} busy={!!busy} top={opening ?? <PersonCard>{name}</PersonCard>}
          panel={canChat ? <SummaryPanel patient={patient} chats={chats} /> : undefined}
          bar={done ? <p role="status" className={`${barCls} justify-center text-base text-ink`}>{t('consult.completed')}</p> : canChat ? composer(false) : undefined}>
          <div aria-live="polite" className="flex flex-col gap-8 xl:pl-12">
            {rest.map((m) => <Turn key={m.id} m={m} />)}
            {busy && (
              <>
                {firstIsUser && <PersonCard>{busy.text}</PersonCard>}
                <div role="status"><p className="text-base leading-5 text-ink">{t('consult.thinking')}</p>{slow && <p className="mt-2 text-sm text-muted">{t('consult.stillWorking')}</p>}</div>
              </>)}
            {pendingQuestion && <GuidedStep question={pendingQuestion} number={questionNo} busy={!!busy} onAnswer={(a) => sendText(a)} />}
            {failed && (
              <div role="alert" className="flex flex-wrap items-center gap-3 text-base leading-6 text-error">
                <span className="min-w-0 flex-1">{t('consult.notSent')}. {failed.msg}</span>
                <Button size="sm" variant="secondary" onClick={() => void send(failed.p)}>{t('common.retry')}</Button>
              </div>)}
            <div ref={end} aria-hidden="true" className="h-px" />
          </div>
        </ChatPage>)}

          {menu && (
            <Modal title={t('consult.menu')} onClose={() => setMenu(false)}>
              <div className="flex flex-col gap-4">
                <Link href={`/app/patients/${patient.id}`} className={menuRow}><PersonIcon size={24} className="shrink-0" />{t('consult.patientRecord')}</Link>
                {!done && canChat && <Field label={t('consult.notes')} hint={t('consult.notesHint')} htmlFor="cn"><Textarea id="cn" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>}
                {!done && canChat && languageOptions(c.languageSetting).length > 1 && <Field label={t('consult.language')} htmlFor="cl"><Select id="cl" value={c.languageSetting} onChange={(e) => void changeLang(e.target.value as LanguageSetting)}>{languageOptions(c.languageSetting).map((l) => <option key={l} value={l}>{t(`lang.${l}` as never)}</option>)}</Select></Field>}
                {canChat && c.mode === 'TRIAGE' && (
                  <label className="flex min-h-12 items-center gap-3 text-base "><input type="checkbox" className="h-5 w-5 accent-brand-800" checked={autoplay} onChange={(e) => { setAutoplay(e.target.checked); writeAutoplay(e.target.checked); if (!e.target.checked) speech().stop(); }} />{t('consult.autoplay')}</label>)}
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
    </AppShell>
  );
}

/** The file chip from the upload chat. */
function FileChip({ name, sub }: { name: string; sub: string }) {
  return (
    <span role="status" className="inline-flex min-h-[50px] max-w-full items-center gap-2.5 rounded-sm border border-card bg-surface py-1.5 pl-2.5 pr-5 font-ui"><span className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-[6px] bg-brand-800 text-white"><FileText size={16} aria-hidden="true" /></span>
      <span className="min-w-0"><span className="block truncate text-sm leading-4 text-ink">{name}</span><span className="block text-xs leading-4 text-muted">{sub}</span></span></span>
  );
}

function Turn({ m }: { m: Chat }) {
  const t = useT();
  if (m.sender === 'USER') return (
    <PersonCard>
      <span className="whitespace-pre-wrap">{m.userMessage}</span>
      {m.manualContext && <span className="mt-1 block text-muted">{m.manualContext}</span>}
      {m.inputType === 'VOICE' && <span className="mt-1 block text-muted">{t('voice.via')}{m.asrProvider ? ` ${m.asrProvider}` : ''}{m.asrLatencyMs ? ` · ${(m.asrLatencyMs / 1000).toFixed(1)} s` : ''}{m.asrFallbackUsed ? ` · ${t('voice.fallback')}` : ''}</span>}
    </PersonCard>);
  const td = m.triageData;
  if (td && td.status === 'ASKING') return <p className="text-base leading-5">{td.next_question}</p>;
  if (td && td.status === 'COMPLETE') return <div id={`msg-${m.id}`} className="scroll-mt-4"><TriageResult r={td.result} chat={m} /></div>;
  if (m.clinicalData) return <div id={`msg-${m.id}`} className="scroll-mt-4"><ClinicalResult r={m.clinicalData} chat={m} /></div>;
  return null;
}
