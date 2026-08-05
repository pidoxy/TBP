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

type Busy = 'idle' | 'recording' | 'triage' | 'compare';

export default function CodeSwitchPage() {
  const [language, setLanguage] = useState<LanguageCode>('ha');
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
      setError('Microphone access denied. You can upload an audio file instead.');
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
      if (data.triage_recommendation) {
        setTriage(
          parseTriageResult(
            data as Parameters<typeof parseTriageResult>[0],
            language
          )
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Triage failed.');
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
        : (['sahara', 'openai', 'gemini'] as AsrProviderName[])
      ).filter((n) => n !== 'mms');
      const data = await compareModels(audioBlob, language, {
        reference: reference.trim() || undefined,
        providers: liveProviders,
      });
      setCompare(data.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed.');
    } finally {
      setBusy('idle');
    }
  }, [audioBlob, language, reference]);

  const lang = getLanguage(language);
  const referralNote = triage ? buildReferralNote(triage, lang.name) : '';

  return (
    <div style={S.page}>
      <Head><title>AidCare CodeSwitch — Voice Triage for How Nigeria Speaks</title></Head>

      <header style={S.header}>
        <h1 style={S.h1}>AidCare <span style={{ color: '#6366f1' }}>CodeSwitch</span></h1>
        <p style={S.sub}>
          Voice-driven CHW triage on code-switched Nigerian speech · Intron Agentic Voice AI Challenge
        </p>
      </header>

      {/* Controls */}
      <section style={S.card}>
        <div style={S.row}>
          <div style={{ flex: 1 }}>
            <label style={S.label}>Dominant language</label>
            <div style={S.chips}>
              {LANGUAGE_ORDER.map((code) => (
                <button key={code} onClick={() => setLanguage(code)}
                  style={{ ...S.chip, ...(language === code ? S.chipOn : {}) }}>
                  {LANGUAGES[code].name}
                </button>
              ))}
            </div>
          </div>
          <div style={{ flex: 1 }}>
            <label style={S.label}>ASR model (serves the triage)</label>
            <div style={S.chips}>
              {(['sahara', 'openai', 'gemini', 'mms'] as AsrProviderName[]).map((name) => {
                const status = providers.find((p) => p.name === name);
                const available = status?.available ?? (name !== 'sahara');
                return (
                  <button key={name} disabled={!available}
                    title={available ? '' : status?.reason || 'unavailable'}
                    onClick={() => setProvider(name)}
                    style={{ ...S.chip, ...(provider === name ? S.chipOn : {}),
                      ...(available ? {} : S.chipDisabled) }}>
                    {PROVIDER_LABELS[name]}{!available && ' ·✕'}
                  </button>
                );
              })}
            </div>
            {language === 'ig' && provider === 'sahara' && (
              <p style={{ ...S.muted, marginTop: 6, fontSize: 12 }}>
                Note: Sahara adds Igbo–English next week. For now it falls back for Igbo —
                use Hausa, Yoruba, or Pidgin to showcase Sahara.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Capture */}
      <section style={S.card}>
        <label style={S.label}>1 · Capture a code-switched voice note</label>
        <div style={S.row}>
          {busy === 'recording' ? (
            <button onClick={stopRecording} style={{ ...S.btn, ...S.btnRec }}>■ Stop recording</button>
          ) : (
            <button onClick={startRecording} style={{ ...S.btn, ...S.btnPrimary }}>● Record</button>
          )}
          <label style={{ ...S.btn, ...S.btnGhost, cursor: 'pointer' }}>
            ⬆ Upload audio
            <input type="file" accept="audio/*" onChange={onUpload} style={{ display: 'none' }} />
          </label>
          {audioUrl && <audio src={audioUrl} controls style={{ height: 36 }} />}
        </div>
        <label style={{ ...S.label, marginTop: 12 }}>
          Reference transcript <span style={S.muted}>(optional — enables live WER/CER in the compare panel)</span>
        </label>
        <input value={reference} onChange={(e) => setReference(e.target.value)}
          placeholder="e.g. BP na high, chest dey pain me since morning"
          style={S.input} />
      </section>

      {/* Actions */}
      <section style={{ ...S.row, marginBottom: 16 }}>
        <button onClick={runTriage} disabled={!audioBlob || busy !== 'idle'}
          style={{ ...S.btn, ...S.btnPrimary, opacity: !audioBlob || busy !== 'idle' ? 0.5 : 1 }}>
          {busy === 'triage' ? 'Running triage…' : `2 · Run agentic triage (${PROVIDER_LABELS[provider]})`}
        </button>
        <button onClick={runCompare} disabled={!audioBlob || busy !== 'idle'}
          style={{ ...S.btn, ...S.btnDark, opacity: !audioBlob || busy !== 'idle' ? 0.5 : 1 }}>
          {busy === 'compare' ? 'Comparing models…' : '3 · Compare all ASR models'}
        </button>
      </section>

      {error && <div style={S.errorBox}>{error}</div>}

      {/* Triage result — the downstream action */}
      {transcript !== null && (
        <section style={S.card}>
          <label style={S.label}>Transcript ({PROVIDER_LABELS[provider]})</label>
          <p style={S.transcript}>{transcript || <em style={S.muted}>empty</em>}</p>

          {triage && (
            <>
              <div style={S.row}>
                <span style={{ ...S.badge, ...riskStyle(triage.risk_level) }}>
                  {triage.risk_level.toUpperCase()} · {triage.urgency_level}
                </span>
                <button onClick={() => speakText(triage.summary_of_findings, language)}
                  style={{ ...S.btn, ...S.btnGhost }}>🔊 {lang.listenSummaryLabel}</button>
              </div>

              <label style={{ ...S.label, marginTop: 12 }}>{lang.symptomsBadgeLabel}</label>
              <div style={S.chips}>
                {triage.extracted_symptoms.map((s, i) => (
                  <span key={i} style={S.symptom}>{s}</span>
                ))}
              </div>

              <label style={{ ...S.label, marginTop: 12 }}>Referral / handover note <span style={S.muted}>(the agentic action)</span></label>
              <pre style={S.referral}>{referralNote}</pre>
              <button onClick={() => navigator.clipboard?.writeText(referralNote)}
                style={{ ...S.btn, ...S.btnGhost }}>⧉ Copy referral</button>
            </>
          )}
        </section>
      )}

      {/* Compare panel — the benchmark, live */}
      {compare && (
        <section style={S.card}>
          <label style={S.label}>ASR model comparison · same clip {reference.trim() ? '· ranked by WER' : ''}</label>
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
            Lower WER/CER = better. Same audio, same reference, identical normalization —
            the code-switching performance story, on screen. Meta MMS (open-source) is
            evaluated in the offline benchmark harness.
          </p>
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
  if (risk === 'high') return { background: '#fee2e2', color: '#b91c1c' };
  if (risk === 'low') return { background: '#dcfce7', color: '#15803d' };
  return { background: '#fef9c3', color: '#a16207' };
}
const fmtPct = (v?: number) => (v === undefined ? '—' : `${(v * 100).toFixed(0)}%`);

// --- inline styles (self-contained; no dependency on the app's design system) --
const S: Record<string, React.CSSProperties> = {
  page: { maxWidth: 880, margin: '0 auto', padding: '32px 20px 80px', fontFamily: 'system-ui, sans-serif', color: '#0f172a' },
  header: { marginBottom: 24 },
  h1: { fontSize: 34, fontWeight: 800, margin: 0 },
  sub: { color: '#64748b', marginTop: 6 },
  card: { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 14, padding: 18, marginBottom: 16, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' },
  row: { display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  label: { display: 'block', fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: '#475569', marginBottom: 8 },
  muted: { color: '#94a3b8', fontWeight: 400, textTransform: 'none', letterSpacing: 0 },
  chips: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  chip: { padding: '6px 12px', borderRadius: 999, border: '1px solid #cbd5e1', background: '#f8fafc', cursor: 'pointer', fontSize: 14, fontWeight: 600 },
  chipOn: { background: '#6366f1', color: '#fff', borderColor: '#6366f1' },
  chipDisabled: { opacity: 0.4, cursor: 'not-allowed', textDecoration: 'line-through' },
  btn: { padding: '10px 16px', borderRadius: 10, border: 'none', fontSize: 15, fontWeight: 700, cursor: 'pointer' },
  btnPrimary: { background: '#6366f1', color: '#fff' },
  btnDark: { background: '#0f172a', color: '#fff' },
  btnRec: { background: '#dc2626', color: '#fff' },
  btnGhost: { background: '#f1f5f9', color: '#0f172a' },
  input: { width: '100%', padding: '10px 12px', borderRadius: 10, border: '1px solid #cbd5e1', fontSize: 15 },
  transcript: { fontSize: 17, lineHeight: 1.5, background: '#f8fafc', padding: 12, borderRadius: 10 },
  badge: { padding: '6px 12px', borderRadius: 999, fontWeight: 800, fontSize: 13 },
  symptom: { padding: '4px 10px', borderRadius: 8, background: '#eef2ff', color: '#4338ca', fontSize: 13, fontWeight: 600 },
  referral: { whiteSpace: 'pre-wrap', background: '#0f172a', color: '#e2e8f0', padding: 14, borderRadius: 10, fontSize: 13, lineHeight: 1.5, overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  th: { textAlign: 'left', padding: '8px 10px', borderBottom: '2px solid #e2e8f0', fontSize: 12, textTransform: 'uppercase', color: '#475569' },
  td: { padding: '10px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' },
  errorBox: { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', borderRadius: 10, padding: 12, marginBottom: 16 },
};
