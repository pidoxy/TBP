// pages/codeswitch.tsx — AidCare CodeSwitch
// MLC (Africa) × Intron Agentic Voice AI Challenge · Health / CHW-triage.
// One code-switched voice note drives an agentic triage action (referral), and a
// side-by-side panel benchmarks every ASR model on the SAME clip (live WER/CER).

import { useCallback, useEffect, useRef, useState } from 'react';
import Head from 'next/head';
import { LANGUAGES, LANGUAGE_ORDER, getLanguage } from '@/lib/triage/languages';
import type { LanguageCode, NaijaTriageResult } from '@/lib/triage/types';
import {
  processAudio,
  parseTriageResult,
  compareModels,
  getAsrProviders,
  type AsrProviderName,
  type AsrProviderStatus,
  type AsrCompareEntry,
} from '@/lib/triage/api';
import { speakText } from '@/lib/triage/tts';

const PROVIDER_LABELS: Record<AsrProviderName, string> = {
  sahara: 'Intron Sahara',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  mms: 'Meta MMS',
};
const LIVE_DEMO_PROVIDERS: AsrProviderName[] = ['sahara', 'openai'];

type Busy = 'idle' | 'recording' | 'triage' | 'compare';
type ViewMode = 'care' | 'benchmark';

export default function CodeSwitchPage() {
  // Default to English so mixed English/Pidgin demo clips produce English
  // summaries unless the presenter explicitly switches the output language.
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [providers, setProviders] = useState<AsrProviderStatus[]>([]);
  // Sahara is the intended product default (challenge: product/demo built on Sahara).
  const [provider, setProvider] = useState<AsrProviderName>('sahara');

  const [busy, setBusy] = useState<Busy>('idle');
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [reference, setReference] = useState('');

  const [transcript, setTranscript] = useState<string | null>(null);
  const [triage, setTriage] = useState<NaijaTriageResult | null>(null);
  const [compare, setCompare] = useState<AsrCompareEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actualProvider, setActualProvider] = useState<AsrProviderName | null>(null);
  const [actualModel, setActualModel] = useState<string | null>(null);
  const [actualLatencyMs, setActualLatencyMs] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('care');

  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Load which models are usable right now → drives the picker.
  useEffect(() => {
    getAsrProviders()
      .then((list) => {
        setProviders(list);
        // Prefer Sahara (product default); else fall back to the first available.
        const sahara = list.find((p) => p.name === 'sahara' && p.available);
        const firstAvail = list.find((p) => p.available);
        const chosen = sahara || firstAvail;
        if (chosen) setProvider(chosen.name);
      })
      .catch(() => setProviders([]));
  }, []);

  const resetResults = () => {
    setTranscript(null);
    setTriage(null);
    setCompare(null);
    setError(null);
    setActualProvider(null);
    setActualModel(null);
    setActualLatencyMs(null);
  };

  // ---- Recording (MediaRecorder) ------------------------------------------
  const startRecording = useCallback(async () => {
    resetResults();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setAudioBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
        stream.getTracks().forEach((t) => t.stop());
      };
      mediaRef.current = mr;
      mr.start();
      setBusy('recording');
    } catch {
      setError('We could not access your microphone. You can still upload an audio recording instead.');
    }
  }, []);

  const stopRecording = useCallback(() => {
    mediaRef.current?.stop();
    setBusy('idle');
  }, []);

  const onUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    resetResults();
    setAudioBlob(file);
    setAudioUrl(URL.createObjectURL(file));
  };

  // ---- Agentic triage (the downstream action) ------------------------------
  const runTriage = useCallback(async () => {
    if (!audioBlob) return;
    setBusy('triage');
    setError(null);
    setTriage(null);
    setTranscript(null);
    try {
      const data = await processAudio(audioBlob, language, provider);
      setTranscript(data.transcript || data.input_transcript || data.transcript_text || '');
      setActualProvider(data.asr_provider || provider);
      setActualModel(data.asr_model || null);
      setActualLatencyMs(data.asr_latency_ms || null);
      if (data.triage_recommendation) {
        setTriage(
          parseTriageResult(
            data as Parameters<typeof parseTriageResult>[0],
            language
          )
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not process this recording right now.');
    } finally {
      setBusy('idle');
    }
  }, [audioBlob, language, provider]);

  // ---- Model comparison (the benchmark, live) ------------------------------
  const runCompare = useCallback(async () => {
    if (!audioBlob) return;
    setBusy('compare');
    setError(null);
    setCompare(null);
    try {
      // MMS is a 1B local model — evaluated in the offline benchmark, not the
      // live server (in-process it competes for memory with the RAG stack).
      // The live panel compares the API-based models.
      const liveProviders = (providers.length
        ? providers.map((p) => p.name)
        : LIVE_DEMO_PROVIDERS
      ).filter((n) => LIVE_DEMO_PROVIDERS.includes(n));
      const data = await compareModels(audioBlob, language, {
        reference: reference.trim() || undefined,
        providers: liveProviders,
      });
      setCompare(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'We could not run the benchmark comparison right now.');
    } finally {
      setBusy('idle');
    }
  }, [audioBlob, language, reference]);

  const lang = getLanguage(language);
  const referralNote = triage ? buildReferralNote(triage, lang.name) : '';
  const servedProvider = actualProvider || provider;
  const providerSwitched = Boolean(actualProvider && actualProvider !== provider);
  const transcriptReady = transcript !== null;
  const hasBenchmark = compare && compare.length > 0;
  const riskTone = triage ? riskToneStyle(triage.risk_level) : null;

  return (
    <div style={S.page}>
      <Head>
        <title>AidCare CodeSwitch — Voice Triage for How Nigeria Speaks</title>
        <style>{`
          @keyframes aidcarePulseRing {
            0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(27, 67, 50, 0.18); }
            70% { transform: scale(1.05); box-shadow: 0 0 0 28px rgba(27, 67, 50, 0); }
            100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(27, 67, 50, 0); }
          }
          @keyframes aidcareFadePulse {
            0%, 100% { opacity: 0.28; transform: scale(1); }
            50% { opacity: 0.42; transform: scale(1.04); }
          }
        `}</style>
      </Head>

      <header style={S.topBar}>
        <div style={S.topAction}>{viewMode === 'benchmark' ? '←' : ''}</div>
        <div style={S.brandWordmark}>AidCare</div>
        <div style={S.topAction}>?</div>
      </header>

      <section style={S.modeBar}>
        <button
          onClick={() => setViewMode('care')}
          style={{ ...S.modeBtn, ...(viewMode === 'care' ? S.modeBtnOn : {}) }}
        >
          Care Workflow
        </button>
        <button
          onClick={() => setViewMode('benchmark')}
          style={{ ...S.modeBtn, ...(viewMode === 'benchmark' ? S.modeBtnOn : {}) }}
        >
          Benchmark View
        </button>
      </section>

      {error && <div style={S.errorBox}>{error}</div>}

      {viewMode === 'care' && (
        <section style={S.mobileCanvas}>
          {!audioBlob && busy !== 'recording' && !transcriptReady && (
            <>
              <section style={S.welcomeStage}>
                <div style={S.welcomeCopy}>
                  <h1 style={S.welcomeTitle}>Hello. Let&apos;s listen together.</h1>
                  <p style={S.welcomeText}>
                    Tell us what you are feeling in your own words. You can speak in English, Pidgin, Hausa,
                    Yoruba, or Igbo, and you can mix languages naturally.
                  </p>
                </div>
                <div style={S.centerAction}>
                  <button onClick={startRecording} style={S.bigMicButton}>
                    <span style={S.bigMicIcon}>⌄</span>
                    <span style={S.bigMicLabel}>Speak</span>
                  </button>
                  <div style={S.startLabel}>Tap to start speaking</div>
                </div>
                <div style={S.languagePickerCard}>
                  <div style={S.languagePickerTitle}>What language will you speak? (optional — the care note is always in English)</div>
                  <div style={S.chips}>
                    {LANGUAGE_ORDER.map((code) => (
                      <button
                        key={code}
                        onClick={() => setLanguage(code)}
                        style={{ ...S.chip, ...(language === code ? S.chipOn : {}) }}
                      >
                        {LANGUAGES[code].name}
                      </button>
                    ))}
                  </div>
                </div>
                <label style={{ ...S.secondaryAction, cursor: 'pointer' }}>
                  ⬆ Upload a voice note
                  <input type="file" accept="audio/*" onChange={onUpload} style={{ display: 'none' }} />
                </label>
              </section>

              <div style={{ textAlign: 'center', fontSize: 13, color: 'var(--color-muted)', marginTop: 4 }}>
                Powered by Intron Sahara · model choice lives in Benchmark View
              </div>
            </>
          )}

          {busy === 'recording' && (
            <section style={S.listeningStage}>
              <div style={S.listeningPill}>Listening</div>
              <div style={S.listeningOrbShell}>
                <div style={S.pulseOuter} />
                <div style={S.pulseInner} />
                <button onClick={stopRecording} style={{ ...S.bigMicButton, ...S.listeningMicButton }}>
                  <span style={S.bigMicIcon}>⌄</span>
                </button>
              </div>
              <h2 style={S.listeningTitle}>We&apos;re listening.</h2>
              <p style={S.listeningText}>
                Speak naturally. Tell us what is hurting, what feels different, or what worries you.
              </p>
              <p style={S.listeningTextSoft}>
                Take your time. Pause whenever you need to.
              </p>
              <button onClick={stopRecording} style={S.primaryWideButton}>
                ⬤ Stop and review
              </button>
            </section>
          )}

          {audioBlob && !transcriptReady && busy === 'idle' && (
            <section style={S.reviewStage}>
              <div style={S.reviewIcon}>◉</div>
              <h2 style={S.reviewTitle}>Your voice note is ready</h2>
              <p style={S.reviewText}>
                We have your recording. We can now transcribe it, check the urgency, and prepare a short note for follow-up care.
              </p>
              {audioUrl && <audio src={audioUrl} controls style={S.audioPlayer} />}
              <div style={S.actionsStack}>
                <button onClick={runTriage} disabled={busy !== 'idle'} style={S.primaryWideButton}>
                  Review symptoms and next steps
                </button>
                <button onClick={startRecording} style={S.secondaryWideButton}>
                  Record again
                </button>
              </div>
            </section>
          )}

          {audioBlob && busy === 'triage' && (
            <section style={S.processingStage}>
              <div style={S.processingPill}>Working on your recording</div>
              <div style={S.processingOrbShell}>
                <div style={S.pulseOuter} />
                <div style={S.pulseInner} />
                <div style={S.processingOrbCore}>···</div>
              </div>
              <h2 style={S.processingTitle}>We&apos;re reviewing the voice note now.</h2>
              <p style={S.processingText}>
                We&apos;re transcribing the recording, checking the symptoms, and preparing the next steps.
              </p>
              <div style={S.processingSteps}>
                <div style={S.processingStep}>1. Transcribing the recording</div>
                <div style={S.processingStep}>2. Checking urgency and symptoms</div>
                <div style={S.processingStep}>3. Preparing the care note</div>
              </div>
            </section>
          )}

          {transcriptReady && (
            <>
              <section style={S.confirmStage}>
                <div style={S.reviewIcon}>◔</div>
                <h2 style={S.reviewTitle}>Please confirm what we heard</h2>
                <p style={S.reviewText}>This is the message we heard from your recording.</p>
                <div style={S.transcriptCard}>
                  <p style={S.transcriptQuote}>{transcript || ''}</p>
                  <div style={S.transcriptDivider} />
                  <button onClick={() => transcript && speakText(transcript, language)} style={S.listenButton}>
                    🔊 Play it back
                  </button>
                </div>
                <div style={S.actionsStack}>
                  <button onClick={startRecording} style={S.secondaryWideButton}>
                    Record it again
                  </button>
                  <button onClick={() => {}} style={{ ...S.primaryWideButton, opacity: 0.98, cursor: 'default' }}>
                    This looks right
                  </button>
                </div>
              </section>

              {triage && (
                <section style={S.nextStepsStage}>
                  <div style={S.nextStepsIconShell}>
                    <div style={S.nextStepsIcon}>{triage.risk_level === 'high' ? '!' : '+'}</div>
                  </div>
                  <h2 style={S.nextStepsTitle}>Recommended next steps</h2>
                  <div style={{ ...S.nextStepsUrgency, color: riskLabelColor(triage.risk_level) }}>
                    {triage.risk_level === 'high' ? 'Please seek urgent care now.' : triage.urgency_level}
                  </div>
                  <p style={S.nextStepsText}>{triage.summary_of_findings}</p>

                  <div style={S.actionsStack}>
                    <button onClick={() => navigator.clipboard?.writeText(referralNote)} style={S.primaryWideButton}>
                      Copy care note
                    </button>
                    <button onClick={() => speakText(triage.summary_of_findings, language)} style={S.secondaryWideButton}>
                      Play spoken summary
                    </button>
                  </div>

                  <div style={S.symptomPanel}>
                    <div style={S.symptomPanelTitle}>What we picked up</div>
                    <div style={S.chips}>
                      {triage.extracted_symptoms.map((s, i) => (
                        <span key={i} style={S.symptom}>{s}</span>
                      ))}
                    </div>
                  </div>

                  <div style={S.referralPanel}>
                    <div style={S.referralPanelTitle}>Care note for follow-up</div>
                    <pre style={S.referral}>{referralNote}</pre>
                  </div>

                  <div style={{ ...S.warningPanel, ...(riskTone || {}) }}>
                    This tool offers support information for a community health worker or care team. It does not replace a clinician&apos;s judgment or a final diagnosis.
                  </div>

                  <div style={S.metaRow}>
                    <span style={S.metaPill}>Requested: {PROVIDER_LABELS[provider]}</span>
                    <span style={{ ...S.metaPill, ...(providerSwitched ? S.metaPillWarn : {}) }}>
                      Served: {PROVIDER_LABELS[servedProvider]}
                    </span>
                    {actualModel && <span style={S.metaPill}>{actualModel}</span>}
                    {actualLatencyMs ? <span style={S.metaPill}>{Math.round(actualLatencyMs)} ms</span> : null}
                  </div>
                </section>
              )}
            </>
          )}

          <section style={S.demoControlsCard}>
            <div style={S.demoControlsTitle}>Language and benchmark controls</div>
            <div style={S.demoControlsMeta}>
              These controls support testing and benchmarking in the demo. They are separate from the main patient care flow.
            </div>
            <div style={S.fieldGroup}>
              <label style={S.fieldLabel}>Reference transcript for benchmark view</label>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. BP na high, chest dey pain me since morning"
                style={S.input}
              />
            </div>
            <div style={S.row}>
              <button onClick={runCompare} disabled={!audioBlob || busy !== 'idle'} style={{ ...S.btn, ...S.btnDark, opacity: !audioBlob || busy !== 'idle' ? 0.5 : 1 }}>
                {busy === 'compare' ? 'Comparing models…' : 'Compare models on this clip'}
              </button>
            </div>
            {busy === 'compare' && (
              <div style={S.compareStatusCard}>
                <div style={S.compareStatusTitle}>Benchmark in progress</div>
                <div style={S.compareStatusText}>
                  We&apos;re running the same clip through each model so you can compare the transcripts, latency, and error rates fairly. OpenAI usually returns first; Sahara can take up to about 40 seconds on the same clip.
                </div>
              </div>
            )}
          </section>

          <div style={S.emergencyDock}>
            <button style={S.emergencyButton}>If this feels urgent or life-threatening, seek emergency help now.</button>
          </div>
        </section>
      )}

      {/* Compare panel — the benchmark, live */}
      {(viewMode === 'benchmark' || hasBenchmark) && (
        <section style={S.card}>
          <label style={S.label}>Benchmark view · same clip {reference.trim() ? '· ranked by WER' : ''}</label>
          <p style={S.sectionIntro}>
            This is the judging surface for code-switch quality: same audio, same reference,
            same normalization, different ASR providers.
          </p>
          <div style={S.benchmarkControlsCard}>
            <div style={S.benchmarkControlsTitle}>Run the benchmark from here</div>
            <div style={S.benchmarkControlsText}>
              {audioBlob
                ? 'A clip is ready. Add a reference transcript if you have one, then compare Sahara and OpenAI on the same audio.'
                : 'No clip is loaded yet. First record or upload a voice note in Care Workflow, then come back here to compare models.'}
            </div>
            <div style={S.metaRow}>
              <span style={S.metaPill}>{audioBlob ? 'Clip loaded' : 'No clip loaded'}</span>
              {audioBlob?.type ? <span style={S.metaPill}>{audioBlob.type}</span> : null}
              {compare?.length ? <span style={S.metaPill}>{compare.length} model results</span> : null}
            </div>
            <div style={S.fieldGroup}>
              <label style={S.fieldLabel}>Reference transcript for benchmark view</label>
              <input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="e.g. BP na high, chest dey pain me since morning"
                style={S.input}
              />
            </div>
            <div style={S.row}>
              <button
                onClick={runCompare}
                disabled={!audioBlob || busy !== 'idle'}
                style={{ ...S.btn, ...S.btnDark, opacity: !audioBlob || busy !== 'idle' ? 0.5 : 1 }}
              >
                {busy === 'compare' ? 'Comparing models…' : 'Compare models on this clip'}
              </button>
            </div>
            {busy === 'compare' && (
              <div style={S.compareStatusCard}>
                <div style={S.compareStatusTitle}>Benchmark in progress</div>
                <div style={S.compareStatusText}>
                  We&apos;re running the same clip through each model so the comparison table can fill in below. OpenAI usually returns first; Sahara can take up to about 40 seconds on the same clip.
                </div>
              </div>
            )}
          </div>
          {!hasBenchmark && (
            <div style={S.emptyBench}>
              <div style={S.emptyBenchTitle}>No benchmark results yet</div>
              <div style={S.emptyBenchText}>
                Record or upload audio, optionally add a reference transcript, then run “Compare models on this clip”
                to fill the comparison table.
              </div>
            </div>
          )}
          {hasBenchmark && (
            <>
              <div style={S.benchmarkTopline}>
                {reference.trim()
                  ? 'Reference provided: WER and CER are shown for a like-for-like comparison.'
                  : 'No reference transcript yet: latency and transcript quality differences can still be compared.'}
              </div>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Model</th>
                    <th style={S.th}>Transcript</th>
                    <th style={S.th}>Latency</th>
                    {reference.trim() && <th style={S.th}>WER</th>}
                    {reference.trim() && <th style={S.th}>CER</th>}
                  </tr>
                </thead>
                <tbody>
                  {compare.map((r) => (
                    <tr key={r.provider}>
                      <td style={S.td}><strong>{PROVIDER_LABELS[r.provider]}</strong></td>
                      <td style={S.td}>
                        {r.available
                          ? (r.error ? <span style={S.muted}>error: {r.error}</span> : r.text)
                          : <span style={S.muted}>unavailable — {r.reason}</span>}
                      </td>
                      <td style={S.td}>{r.latency_ms ? `${Math.round(r.latency_ms)} ms` : '—'}</td>
                      {reference.trim() && <td style={S.td}>{fmtPct(r.wer)}</td>}
                      {reference.trim() && <td style={S.td}>{fmtPct(r.cer)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={S.muted}>
                Lower WER and CER are better. This view keeps the audio, reference, and normalization the same
                so code-switching performance can be compared fairly on screen. Meta MMS (open-source) is
                evaluated in the offline benchmark harness.
              </p>
            </>
          )}
        </section>
      )}
    </div>
  );
}

// --- helpers ---------------------------------------------------------------
function buildReferralNote(t: NaijaTriageResult, langName: string): string {
  const lines = [
    `AIDCARE CODESWITCH — CHW REFERRAL / HANDOVER`,
    `Language: ${langName}`,
    `Urgency: ${t.urgency_level} (${t.risk_level})`,
    ``,
    `Findings: ${t.summary_of_findings}`,
    ``,
    `Presenting symptoms: ${t.extracted_symptoms.join(', ') || '—'}`,
    ``,
    `Recommended actions:`,
    // Engine may already prefix actions with "1." — strip it so we don't double-number.
    ...t.recommended_actions_for_chw.map(
      (a, i) => `  ${i + 1}. ${a.replace(/^\s*\d+[.)]\s*/, '')}`
    ),
  ];
  if (t.evidence_based_notes) lines.push('', `Guideline notes: ${t.evidence_based_notes}`);
  return lines.join('\n');
}

function riskStyle(risk: string): React.CSSProperties {
  if (risk === 'high') return { background: 'var(--color-subtle)', color: 'var(--color-act-fg)' };
  if (risk === 'low') return { background: 'var(--color-subtle)', color: 'var(--color-brand-800)' };
  return { background: 'var(--color-subtle)', color: 'var(--color-monitor)' };
}
function riskLabelColor(risk: string): string {
  if (risk === 'high') return 'var(--color-act-fg)';
  if (risk === 'low') return 'var(--color-brand-800)';
  return 'var(--color-monitor)';
}
function riskToneStyle(risk: string): React.CSSProperties {
  if (risk === 'high') return { background: 'var(--color-subtle)', borderColor: 'var(--color-emergency)' };
  if (risk === 'low') return { background: 'var(--color-subtle)', borderColor: 'var(--color-ok-fg)' };
  return { background: 'var(--color-subtle)', borderColor: 'var(--color-muted)' };
}
const fmtPct = (v?: number) => (v === undefined ? '—' : `${(v * 100).toFixed(0)}%`);

// Paper-derived presentation; voice and benchmark behavior remain unchanged.
const S: Record<string, React.CSSProperties> = {
  page: {
    maxWidth: 1440,
    minHeight: '100vh',
    margin: '0 auto',
    padding: '20px 16px 96px',
    fontFamily: 'var(--font-sans)',
    color: 'var(--color-ink)',
    background: 'var(--color-subtle)',
  },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '6px 4px 16px',
  },
  topAction: {
    width: 36,
    height: 36,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    color: 'var(--color-muted)',
    fontSize: 20,
    fontWeight: 600,
  },
  brandWordmark: {
    fontFamily: 'var(--font-sans)',
    fontSize: 24,
    fontWeight: 600,
    letterSpacing: -0.7,
    color: 'var(--color-brand-800)',
  },
  modeBar: {
    display: 'inline-flex',
    gap: 8,
    padding: 6,
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    marginBottom: 16,
    boxShadow: 'none',
  },
  modeBtn: {
    padding: '10px 16px',
    borderRadius: 8,
    border: 'none',
    background: 'transparent',
    color: 'var(--color-muted)',
    fontSize: 14,
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: 'var(--font-sans)',
  },
  modeBtnOn: {
    background: 'var(--color-brand-800)',
    color: '#FFFFFF',
    boxShadow: 'none',
  },
  mobileCanvas: {
    maxWidth: 430,
    margin: '0 auto',
    display: 'grid',
    gap: 16,
  },
  welcomeStage: {
    padding: '18px 14px 8px',
    display: 'grid',
    gap: 24,
  },
  welcomeCopy: {
    textAlign: 'center',
    display: 'grid',
    gap: 12,
  },
  welcomeTitle: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 32,
    lineHeight: 1.08,
    fontWeight: 600,
    letterSpacing: -1.2,
    color: 'var(--color-ink)',
  },
  welcomeText: {
    margin: 0,
    fontSize: 16,
    lineHeight: 1.7,
    color: 'var(--color-muted)',
  },
  centerAction: {
    display: 'grid',
    placeItems: 'center',
    gap: 12,
  },
  bigMicButton: {
    width: 204,
    height: 204,
    borderRadius: '50%',
    border: '12px solid var(--color-line)',
    background: 'var(--color-subtle)',
    boxShadow: 'none',
    display: 'grid',
    placeItems: 'center',
    cursor: 'pointer',
    color: 'var(--color-brand-800)',
  },
  bigMicIcon: {
    fontSize: 52,
    lineHeight: 1,
    transform: 'rotate(180deg)',
    display: 'block',
  },
  bigMicLabel: {
    display: 'block',
    marginTop: 6,
    fontFamily: 'var(--font-sans)',
    fontSize: 24,
    fontWeight: 600,
  },
  startLabel: {
    fontSize: 15,
    color: 'var(--color-muted)',
  },
  languagePickerCard: {
    padding: 18,
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    boxShadow: 'none',
    display: 'grid',
    gap: 14,
  },
  languagePickerTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 18,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  chips: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  chip: {
    padding: '9px 14px',
    borderRadius: 8,
    border: '1px solid var(--color-subtle)',
    background: 'var(--color-surface)',
    cursor: 'pointer',
    fontSize: 14,
    fontWeight: 600,
    color: 'var(--color-brand-800)',
  },
  chipOn: {
    background: 'var(--color-brand-800)',
    color: '#FFFFFF',
    borderColor: 'var(--color-brand-800)',
  },
  chipDisabled: {
    opacity: 0.42,
    cursor: 'not-allowed',
    textDecoration: 'line-through',
  },
  secondaryAction: {
    height: 54,
    borderRadius: 8,
    border: '1px solid var(--color-line)',
    background: 'var(--color-surface)',
    color: 'var(--color-brand-800)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 15,
    fontWeight: 600,
    boxShadow: 'none',
  },
  demoControlsCard: {
    padding: 18,
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    boxShadow: 'none',
    display: 'grid',
    gap: 12,
  },
  demoControlsTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 18,
    fontWeight: 600,
    color: 'var(--color-brand-800)',
  },
  demoControlsMeta: {
    fontSize: 14,
    lineHeight: 1.6,
    color: 'var(--color-muted)',
  },
  microNote: {
    margin: 0,
    padding: '10px 12px',
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    color: 'var(--color-act-fg)',
    fontSize: 13,
    lineHeight: 1.5,
  },
  listeningStage: {
    minHeight: 620,
    display: 'grid',
    alignContent: 'center',
    justifyItems: 'center',
    gap: 16,
    padding: '24px 14px',
  },
  listeningPill: {
    padding: '8px 16px',
    borderRadius: 8,
    background: 'var(--color-subtle)',
    color: 'var(--color-muted)',
    fontSize: 14,
    fontWeight: 600,
  },
  listeningOrbShell: {
    position: 'relative',
    width: 240,
    height: 240,
    display: 'grid',
    placeItems: 'center',
  },
  pulseOuter: {
    position: 'absolute',
    inset: 8,
    borderRadius: '50%',
    background: 'var(--color-subtle)',
    animation: 'aidcareFadePulse 2.4s ease-in-out infinite',
  },
  pulseInner: {
    position: 'absolute',
    inset: 34,
    borderRadius: '50%',
    background: 'var(--color-subtle)',
    animation: 'aidcarePulseRing 2.1s ease-out infinite',
  },
  listeningMicButton: {
    position: 'relative',
    zIndex: 1,
    width: 156,
    height: 156,
  },
  listeningTitle: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 32,
    lineHeight: 1.1,
    fontWeight: 600,
    color: 'var(--color-brand-800)',
    textAlign: 'center',
  },
  listeningText: {
    margin: 0,
    maxWidth: 320,
    textAlign: 'center',
    color: 'var(--color-muted)',
    fontSize: 16,
    lineHeight: 1.65,
  },
  listeningTextSoft: {
    margin: 0,
    color: 'var(--color-muted)',
    fontSize: 14,
    textAlign: 'center',
  },
  processingStage: {
    minHeight: 620,
    display: 'grid',
    alignContent: 'center',
    justifyItems: 'center',
    gap: 16,
    padding: '24px 14px',
    textAlign: 'center',
  },
  processingPill: {
    padding: '8px 16px',
    borderRadius: 8,
    background: 'var(--color-subtle)',
    color: 'var(--color-muted)',
    fontSize: 14,
    fontWeight: 600,
  },
  processingOrbShell: {
    position: 'relative',
    width: 220,
    height: 220,
    display: 'grid',
    placeItems: 'center',
  },
  processingOrbCore: {
    position: 'relative',
    zIndex: 1,
    width: 120,
    height: 120,
    borderRadius: '50%',
    background: 'var(--color-subtle)',
    boxShadow: 'none',
    display: 'grid',
    placeItems: 'center',
    color: 'var(--color-brand-800)',
    fontFamily: 'var(--font-sans)',
    fontSize: 34,
    fontWeight: 600,
    letterSpacing: 4,
  },
  processingTitle: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 30,
    lineHeight: 1.1,
    fontWeight: 600,
    color: 'var(--color-brand-800)',
    maxWidth: 340,
  },
  processingText: {
    margin: 0,
    maxWidth: 340,
    color: 'var(--color-muted)',
    fontSize: 16,
    lineHeight: 1.65,
  },
  processingSteps: {
    width: '100%',
    maxWidth: 360,
    display: 'grid',
    gap: 10,
    marginTop: 4,
  },
  processingStep: {
    padding: '12px 14px',
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    color: 'var(--color-brand-800)',
    fontSize: 14,
    fontWeight: 600,
    textAlign: 'left',
  },
  primaryWideButton: {
    minHeight: 56,
    width: '100%',
    border: 'none',
    borderRadius: 8,
    background: 'var(--color-brand-800)',
    color: '#FFFFFF',
    fontFamily: 'var(--font-sans)',
    fontSize: 15,
    fontWeight: 600,
    padding: '0 24px',
    cursor: 'pointer',
    boxShadow: 'none',
  },
  secondaryWideButton: {
    minHeight: 56,
    width: '100%',
    border: '1px solid var(--color-line)',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-brand-800)',
    fontFamily: 'var(--font-sans)',
    fontSize: 15,
    fontWeight: 600,
    padding: '0 24px',
    cursor: 'pointer',
  },
  reviewStage: {
    padding: '26px 18px',
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    boxShadow: 'none',
    display: 'grid',
    gap: 14,
    justifyItems: 'center',
    textAlign: 'center',
  },
  reviewIcon: {
    width: 64,
    height: 64,
    borderRadius: '50%',
    background: 'var(--color-subtle)',
    color: 'var(--color-brand-800)',
    display: 'grid',
    placeItems: 'center',
    fontSize: 24,
    fontWeight: 600,
  },
  reviewTitle: {
    margin: 0,
    fontFamily: 'var(--font-sans)',
    fontSize: 28,
    lineHeight: 1.15,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  reviewText: {
    margin: 0,
    color: 'var(--color-ink)',
    fontSize: 15,
    lineHeight: 1.65,
    maxWidth: 340,
  },
  audioPlayer: {
    width: '100%',
    maxWidth: 340,
    borderRadius: 8,
  },
  actionsStack: {
    width: '100%',
    display: 'grid',
    gap: 10,
  },
  confirmStage: {
    padding: '26px 18px 6px',
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    boxShadow: 'none',
    display: 'grid',
    gap: 14,
    justifyItems: 'center',
    textAlign: 'center',
  },
  transcriptCard: {
    width: '100%',
    padding: 18,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    display: 'grid',
    gap: 16,
  },
  transcriptQuote: {
    margin: 0,
    fontSize: 18,
    lineHeight: 1.7,
    color: 'var(--color-ink)',
    textAlign: 'left',
  },
  transcriptDivider: {
    height: 1,
    background: 'var(--color-line)',
  },
  listenButton: {
    minHeight: 48,
    border: 'none',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-brand-800)',
    fontSize: 15,
    fontWeight: 600,
    cursor: 'pointer',
  },
  nextStepsStage: {
    padding: '24px 18px',
    borderRadius: 8,
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    boxShadow: 'none',
    display: 'grid',
    gap: 14,
  },
  nextStepsIconShell: {
    width: 82,
    height: 82,
    margin: '0 auto',
    borderRadius: '50%',
    background: 'var(--color-subtle)',
    display: 'grid',
    placeItems: 'center',
  },
  nextStepsIcon: {
    width: 48,
    height: 48,
    borderRadius: '50%',
    background: 'var(--color-act-fg)',
    color: 'var(--color-surface)',
    display: 'grid',
    placeItems: 'center',
    fontSize: 26,
    fontWeight: 600,
  },
  nextStepsTitle: {
    margin: 0,
    textAlign: 'center',
    fontFamily: 'var(--font-sans)',
    fontSize: 30,
    lineHeight: 1.08,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  nextStepsUrgency: {
    textAlign: 'center',
    fontFamily: 'var(--font-sans)',
    fontSize: 18,
    fontWeight: 600,
  },
  nextStepsText: {
    margin: 0,
    fontSize: 15,
    lineHeight: 1.7,
    color: 'var(--color-ink)',
    textAlign: 'center',
  },
  symptomPanel: {
    padding: 16,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    display: 'grid',
    gap: 12,
  },
  symptomPanelTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 16,
    fontWeight: 600,
    color: 'var(--color-brand-800)',
  },
  symptom: {
    padding: '7px 12px',
    borderRadius: 8,
    background: 'var(--color-surface)',
    color: 'var(--color-brand-800)',
    fontSize: 13,
    fontWeight: 600,
    border: '1px solid var(--color-line)',
  },
  referralPanel: {
    padding: 16,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    display: 'grid',
    gap: 12,
  },
  referralPanelTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 16,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  referral: {
    whiteSpace: 'pre-wrap',
    margin: 0,
    color: 'var(--color-ink)',
    fontSize: 13,
    lineHeight: 1.65,
    overflowX: 'auto',
    fontFamily: 'var(--font-sans)',
  },
  warningPanel: {
    padding: '14px 16px',
    borderRadius: 8,
    border: '1px solid var(--color-line)',
    color: 'var(--color-muted)',
    fontSize: 14,
    lineHeight: 1.6,
  },
  metaRow: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    justifyContent: 'center',
  },
  metaPill: {
    padding: '8px 12px',
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    color: 'var(--color-muted)',
    fontSize: 12,
    fontWeight: 600,
  },
  metaPillWarn: {
    background: 'var(--color-subtle)',
    borderColor: 'var(--color-line)',
    color: 'var(--color-act-fg)',
  },
  fieldGroup: { display: 'grid', gap: 8 },
  fieldLabel: {
    fontSize: 13,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  input: {
    width: '100%',
    padding: '14px 16px',
    borderRadius: 8,
    border: '1px solid var(--color-line)',
    fontSize: 15,
    color: 'var(--color-ink)',
    background: 'var(--color-surface)',
  },
  row: {
    display: 'flex',
    gap: 12,
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  btn: {
    padding: '12px 18px',
    borderRadius: 8,
    border: 'none',
    fontSize: 15,
    fontWeight: 600,
    cursor: 'pointer',
    fontFamily: 'var(--font-sans)',
  },
  btnDark: {
    background: 'var(--color-brand-800)',
    color: '#FFFFFF',
    boxShadow: 'none',
  },
  compareStatusCard: {
    marginTop: 4,
    padding: 14,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    display: 'grid',
    gap: 8,
  },
  compareStatusTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 15,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  compareStatusText: {
    fontSize: 14,
    lineHeight: 1.6,
    color: 'var(--color-muted)',
  },
  emergencyDock: {
    position: 'sticky',
    bottom: 16,
    paddingTop: 4,
  },
  emergencyButton: {
    width: '100%',
    minHeight: 58,
    border: 'none',
    borderRadius: 8,
    background: 'var(--color-act-fg)',
    color: 'var(--color-surface)',
    fontFamily: 'var(--font-sans)',
    fontSize: 15,
    fontWeight: 600,
    padding: '0 20px',
    boxShadow: 'none',
  },
  card: {
    background: 'var(--color-surface)',
    border: '1px solid var(--color-line)',
    borderRadius: 8,
    padding: 22,
    margin: '24px auto 0',
    maxWidth: 1180,
    boxShadow: 'none',
  },
  label: {
    display: 'block',
    fontSize: 12,
    fontWeight: 600,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: 'var(--color-muted)',
    marginBottom: 10,
  },
  sectionIntro: {
    color: 'var(--color-muted)',
    marginTop: 0,
    marginBottom: 14,
    fontSize: 14,
    lineHeight: 1.6,
  },
  benchmarkControlsCard: {
    padding: 18,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    display: 'grid',
    gap: 12,
    marginBottom: 14,
  },
  benchmarkControlsTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 18,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  benchmarkControlsText: {
    fontSize: 14,
    lineHeight: 1.6,
    color: 'var(--color-muted)',
  },
  emptyBench: {
    padding: 18,
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px dashed var(--color-line)',
    marginBottom: 12,
  },
  emptyBenchTitle: {
    fontFamily: 'var(--font-sans)',
    fontSize: 17,
    fontWeight: 600,
    color: 'var(--color-ink)',
  },
  emptyBenchText: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 1.6,
    color: 'var(--color-muted)',
  },
  benchmarkTopline: {
    marginBottom: 12,
    padding: '14px 16px',
    borderRadius: 8,
    background: 'var(--color-subtle)',
    border: '1px solid var(--color-line)',
    color: 'var(--color-brand-800)',
    fontSize: 14,
    lineHeight: 1.6,
    fontWeight: 600,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 14,
    background: 'var(--color-surface)',
    borderRadius: 8,
    overflow: 'hidden',
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    borderBottom: '1px solid var(--color-line)',
    fontSize: 12,
    textTransform: 'uppercase',
    color: 'var(--color-muted)',
    fontWeight: 600,
  },
  td: {
    padding: '12px',
    borderBottom: '1px solid var(--color-subtle)',
    verticalAlign: 'top',
    color: 'var(--color-ink)',
  },
  muted: {
    color: 'var(--color-muted)',
    fontWeight: 400,
    textTransform: 'none',
    letterSpacing: 0,
  },
  errorBox: {
    background: 'var(--color-subtle)',
    color: 'var(--color-act-fg)',
    border: '1px solid var(--color-line)',
    borderRadius: 8,
    padding: 14,
    marginBottom: 16,
  },
};
