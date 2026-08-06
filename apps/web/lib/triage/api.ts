// lib/api.ts — Typed API wrappers for backend calls
// All calls go to the shared aidcare-backend server

import { LanguageCode, NaijaTriageResult } from '@/lib/triage/types';

const API_BASE_URL = `${process.env.NEXT_PUBLIC_API_URL || ''}/api/v1`;

// Preserve the real filename/extension so the ASR backend infers the correct
// audio format. MediaRecorder blobs are webm; uploaded files keep their own name
// (a .mp3 mislabeled as .webm makes OpenAI reject it as "corrupted/unsupported").
function audioFileName(blob: Blob): string {
  if (typeof File !== 'undefined' && blob instanceof File && blob.name) return blob.name;
  const t = blob.type || '';
  const ext = t.includes('mp4') || t.includes('m4a')
    ? 'm4a'
    : t.includes('mpeg') || t.includes('mp3')
      ? 'mp3'
      : t.includes('wav')
        ? 'wav'
        : t.includes('ogg')
          ? 'ogg'
          : 'webm';
  return `recording.${ext}`;
}

// ---------------------------------------------------------------------------
// Multilingual conversation continuation
// ---------------------------------------------------------------------------

export async function continueConversation(
  conversationHistory: string,
  latestMessage: string,
  language: LanguageCode
): Promise<{
  response: string;
  language: string;
  conversation_complete: boolean;
  should_auto_complete: boolean;
}> {
  const res = await fetch(`${API_BASE_URL}/naija/continue_conversation/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      conversation_history: conversationHistory,
      latest_message: latestMessage,
      language,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Conversation API error ${res.status}: ${err}`);
  }

  return res.json();
}

// ---------------------------------------------------------------------------
// Multilingual triage from text transcript
// ---------------------------------------------------------------------------

export async function processText(
  transcriptText: string,
  language: LanguageCode
): Promise<{
  mode: string;
  language: string;
  input_transcript: string;
  extracted_symptoms: string[];
  triage_recommendation: {
    summary_of_findings: string;
    recommended_actions_for_chw: string[];
    urgency_level: string;
    key_guideline_references?: string[];
    important_notes_for_chw?: string[];
    evidence_based_notes?: string;
  };
}> {
  const res = await fetch(`${API_BASE_URL}/naija/process_text/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      transcript_text: transcriptText,
      language,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Triage API error ${res.status}: ${err}`);
  }

  return res.json();
}

// ---------------------------------------------------------------------------
// Multilingual audio triage
// Returns transcript for display, then same triage_recommendation structure
// ---------------------------------------------------------------------------

export async function processAudio(
  audioBlob: Blob,
  language: LanguageCode,
  provider?: AsrProviderName,
  outputLanguage?: LanguageCode
): Promise<{
  transcript?: string;
  triage_recommendation?: {
    summary_of_findings: string;
    recommended_actions_for_chw: string[];
    urgency_level: string;
  };
  extracted_symptoms?: string[];
  language?: string;
  // Full-pipeline response names the transcript `input_transcript`;
  // the transcription-only path uses `transcript_text`.
  input_transcript?: string;
  transcript_text?: string;
  asr_provider?: AsrProviderName;
  asr_model?: string;
  asr_latency_ms?: number;
  requested_provider?: string;
}> {
  const formData = new FormData();
  formData.append('audio_file', audioBlob, audioFileName(audioBlob));
  formData.append('language', language);
  if (provider) formData.append('provider', provider);
  // Care-note output language — default English so the clinical handoff is English
  // even when the patient speaks a mixed/other language.
  formData.append('output_language', outputLanguage || 'en');

  const res = await fetch(`${API_BASE_URL}/naija/process_audio/`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Audio API error ${res.status}: ${err}`);
  }

  return res.json();
}

// ---------------------------------------------------------------------------
// Code-switch ASR: model picker + side-by-side "compare models" panel
// ---------------------------------------------------------------------------

export type AsrProviderName = 'sahara' | 'openai' | 'gemini' | 'mms';

export interface AsrProviderStatus {
  name: AsrProviderName;
  available: boolean;
  reason: string;
}

export interface AsrCompareEntry {
  provider: AsrProviderName;
  available: boolean;
  reason?: string;
  model?: string;
  text?: string;
  latency_ms?: number;
  error?: string | null;
  wer?: number; // present only when a reference transcript was supplied
  cer?: number;
}

// GET /asr/providers — which models are usable right now (drives the picker)
export async function getAsrProviders(): Promise<AsrProviderStatus[]> {
  const res = await fetch(`${API_BASE_URL}/asr/providers/`);
  if (!res.ok) throw new Error(`ASR providers error ${res.status}`);
  const data = await res.json();
  return data.providers as AsrProviderStatus[];
}

// POST /asr/compare — run ALL models on one clip; WER/CER when reference given
export async function compareModels(
  audioBlob: Blob,
  language: LanguageCode,
  opts?: { reference?: string; providers?: AsrProviderName[] }
): Promise<{ language: string; reference: string | null; results: AsrCompareEntry[] }> {
  const formData = new FormData();
  formData.append('audio_file', audioBlob, audioFileName(audioBlob));
  formData.append('language', language);
  if (opts?.reference) formData.append('reference', opts.reference);
  if (opts?.providers?.length) formData.append('providers', opts.providers.join(','));

  const res = await fetch(`${API_BASE_URL}/asr/compare/`, {
    method: 'POST',
    body: formData,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`ASR compare error ${res.status}: ${err}`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// Parse raw triage API response into a typed NaijaTriageResult
// ---------------------------------------------------------------------------

export function parseTriageResult(
  data: Awaited<ReturnType<typeof processText>>,
  language: LanguageCode
): NaijaTriageResult {
  const rec = data.triage_recommendation;
  const urgencyLower = (rec.urgency_level || '').toLowerCase();

  let risk_level: 'high' | 'moderate' | 'low' = 'moderate';
  if (
    urgencyLower.includes('emergency') ||
    urgencyLower.includes('immediate') ||
    urgencyLower.includes('gaggawa') ||       // Hausa
    urgencyLower.includes('pàjáwìrì') ||      // Yoruba
    urgencyLower.includes('ọsọ') ||           // Igbo
    urgencyLower.includes('emergency')        // Pidgin
  ) {
    risk_level = 'high';
  } else if (
    urgencyLower.includes('urgent') ||
    urgencyLower.includes('refer') ||
    urgencyLower.includes('miƙa') ||          // Hausa
    urgencyLower.includes('ìtọ́kasí') ||       // Yoruba
    urgencyLower.includes('nnyefe') ||        // Igbo
    urgencyLower.includes('hospital')
  ) {
    risk_level = 'moderate';
  } else if (
    urgencyLower.includes('routine') ||
    urgencyLower.includes('monitor') ||
    urgencyLower.includes('home') ||
    urgencyLower.includes('yau da kullum') || // Hausa
    urgencyLower.includes('àsìkò') ||         // Yoruba
    urgencyLower.includes('oge ya')           // Igbo
  ) {
    risk_level = 'low';
  }

  return {
    urgency_level: rec.urgency_level,
    summary_of_findings: rec.summary_of_findings,
    recommended_actions_for_chw: rec.recommended_actions_for_chw || [],
    extracted_symptoms: data.extracted_symptoms || [],
    evidence_based_notes: rec.evidence_based_notes,
    risk_level,
    language,
  };
}
