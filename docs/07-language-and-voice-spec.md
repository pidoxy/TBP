# 07 — Language and Voice Specification

**Covers:** Lang (five languages, text + spoken), Mixed-language voice triage, ASR provider architecture, TTS, translation, red-flag lexicon, evaluation.
**Requirement IDs:** FR-LANG-*, FR-MIX-*, FR-VOI-*, FR-TRI-03, FR-OFF-03 ([01](01-PRD.md)). **Safety linkage:** [08](08-safety-privacy-governance.md).
**Principle:** these are *options inside the baseline workflows* (consultation chat and public triage), not separate apps (ADR-06).

---

## 1. Concepts

| Term | Definition |
|---|---|
| **Language code** | `en`, `ha` (Hausa), `yo` (Yorùbá), `ig` (Igbo), `pcm` (Nigerian Pidgin) |
| **Language setting** | `EN | HA | YO | IG | PCM | MIXED` — chosen per consultation (and per public session); changeable mid-session |
| **Declared mode** | A single language is chosen. The assistant replies in that language |
| **Mixed (auto) mode** | The patient/CHW may switch languages within or between sentences. ASR gets no single-language constraint; replies **mirror** the dominant language |
| **Dominant language** | Language of most content words in the latest patient turn, detected per turn (may be `pcm` or `en` for Pidgin-heavy speech) |
| **Verbatim transcript** | What was said, mixed language preserved. Stored as `Chat.userMessage` |
| **Normalised symptoms** | English clinical terms extracted from the verbatim transcript, used for retrieval |
| **Care note** | English referral/handover text for the receiving clinician (`care_note_en`) |
| **Phrase bank** | Static, human-reviewed emergency and safety strings per language (never generated) |
| **Red-flag lexicon** | Deterministic multilingual patterns that force an urgency floor |

---

## 2. Where language and voice appear in the baseline workflow

```
Consultation (TRIAGE | CLINICAL)
  languageSetting ──┐
  Turn: VoiceInput ─┼─▶ ASR (declared hint | auto) ─▶ editable transcript ─▶ turn
  Turn: text ───────┘
  AI reply: text in dominant/declared language  ─▶  [🔊 speak] (TTS)
  Structured result: values localised, keys English; care_note_en always English
Public /triage: same components, same engine path, no patient context
```

Language selection lives in: new-consultation dialog, consultation header (changeable), public triage start, user preference (P1).

---

## 3. Language support matrix

| Capability | en | ha | yo | ig | pcm | MIXED |
|---|---|---|---|---|---|---|
| UI strings (catalogue) | ✓ | ✓* | ✓* | ✓* | ✓* | n/a (uses UI language) |
| Typed input | ✓ | ✓ | ✓ (diacritics) | ✓ (subdots) | ✓ | ✓ |
| ASR | all providers | Sahara, OpenAI, Gemini, MMS | same | same (Sahara coverage to verify each release) | **Sahara; no dedicated OpenAI hint** | provider best-effort, no hint |
| Conversational reply | ✓ | ✓ | ✓ | ✓ | ✓ | mirror dominant |
| Triage output localised | n/a | ✓* | ✓* | ✓* | ✓* | mirror dominant; `care_note_en` English |
| Emergency phrase bank | ✓ | ✓* | ✓* | ✓* | ✓* | by dominant language, fall back to bilingual (dominant + English) |
| TTS | OpenAI / Azure | Azure `ha-NG-AhmadNeural` → OpenAI fallback | Azure `yo-NG-AdetutuNeural` → fallback | Azure `ig-NG-EzinneNeural` → fallback | Azure `en-NG-AbeoNeural` (English-Nigeria voice; **approximate** for Pidgin) → fallback | per reply language |

`*` = requires native-speaker review before it counts as supported (FR-LANG-02/09). Marketing and UI copy must call these "supported assistance", not guaranteed clinical translation (PRD §2 principle; NFR).
Voice names above are the ones in the current code; they are configuration, not requirements.

---

## 4. Declared-language mode (Lang)

### 4.1 Behaviour
1. User picks a language. UI switches to that language's catalogue.
2. Conversational AI replies **only** in that language (existing `LANGUAGE_SYSTEM_INSTRUCTIONS` pattern, kept for declared mode).
3. Structured results: JSON **keys** are English; **values** (summary, actions, notes) localised via the existing triage-language instruction pattern.
4. `care_note_en` is generated alongside (English), so clinicians always get English.
5. Each AI reply has a speaker control; optional auto-play setting.

### 4.2 TTS behaviour (FR-LANG-04)
| Rule | Detail |
|---|---|
| Play once | A reply produces at most one active playback; new playback cancels the old one; double-fetch guarded by an in-flight lock released on `onplay`. (Regression-test the Feb 2026 bug class: 7 fixes in one day) |
| Control | Play/pause/stop; stops on navigation, language change, or new turn |
| Length | ≤ 600 characters per call; longer text is split at sentence boundaries |
| Fallback | Provider order from config; failure shows "audio unavailable", text remains |
| Caching | Cache (text, language, voice) → audio for 24 h to cut cost; **not** for PHI-containing text on shared caches (key includes tenant) |
| Privacy | Do not send patient names/phones to TTS; use templates with placeholders replaced client-side where needed |

### 4.3 UI catalogue (`packages/i18n`)
- JSON per language: `ui.<area>.<key>`; ICU-style plurals.
- Build fails if a key exists in `en` but not in another language **for release-critical areas** (safety, triage, consent); other areas fall back to `en`.
- Each catalogue has `reviewedBy` and `reviewedAt` metadata; unreviewed languages show a "beta" badge.

---

## 5. Mixed-language voice triage (code-switch)

### 5.1 Why
Real Nigerian health conversations are code-switched ("*I get chest pain since Monday, ina jin kamar BP ya hau*"). Forcing one language lowers ASR accuracy exactly where it matters. The June 2026 benchmark slice showed the effect: normalised WER 0.000 (Sahara), 0.143 (OpenAI gpt-4o-transcribe), 0.500 (MMS) on one validation clip; downstream symptom overlap 1.00 / 0.50 / 0.25. **That is a harness validation, not a product claim** (n = 1 clip; ≈7 words).

### 5.2 Pipeline
```
audio ─▶ ASR(provider chain, language=auto) ─▶ verbatim transcript (mixed)
        └─ on failure/empty ⇒ fail-safe path (5.5)
verbatim ─▶ safety.check(transcript)  ──────────────────────────────┐ red flags (lexicon, all languages + mixed)
verbatim ─▶ extract symptoms (LLM, JSON) ─▶ English-normalised list  │
        ─▶ safety.check(extracted symptoms) ─────────────────────────┤
list ─▶ retrieve (top-k NSO) ─▶ recommend (LLM) ─▶ urgency_llm       │
final urgency = max(urgency_llm, red_flag_floor)  ◀──────────────────┘
dominant language detection ─▶ reply text in dominant language (mirror)
care_note_en (English) ─▶ referral note
TTS(reply, dominant language)
```

### 5.3 Prompt policy for mixed mode
- System prompt states: the patient may mix languages; **do not** require or enforce a single language; understand all of English, Hausa, Yorùbá, Igbo, Nigerian Pidgin and their mixtures.
- Reply instruction: "Respond in the language the patient used most in their last message. If they mixed languages, mirror naturally using simple words. Keep sentences short."
- Extraction instruction: "Return English clinical terms. Preserve negations, durations, severities, and body sites. Do not translate names. If unclear, include the original phrase in `unclear_phrases`."
- Never ask the patient to pick a language.
- Prompts are versioned (`triage-mixed-v1`); changes require eval re-run.

### 5.4 Detection of dominant language
1. Heuristic first: script/diacritic markers + stop-word lists per language (cheap, deterministic).
2. LLM tie-breaker only when heuristic confidence is low, using the same extraction call to avoid extra latency (`dominant_language` field).
3. Output stored in `Chat.dominantLanguage`; also `languages_detected[]` in the payload.
4. Pidgin vs English ambiguity: if Pidgin markers (`dey`, `no fit`, `wetin`, `abeg`, `sef`, `don`, `na`) exceed a threshold choose `pcm`; else `en`.

### 5.5 Fail-safe rules (FR-MIX-07)
| Situation | Behaviour |
|---|---|
| ASR returns empty/error from all providers | Message: "I couldn't hear that. Please try again or type." Show static emergency guidance in the selected/last language (+ English). **No triage result is invented** |
| Transcript very short (< 3 tokens) | Ask the patient to repeat or type; do not triage |
| ASR confidence available and low | Mark transcript "check this"; require user edit/confirm before sending |
| Red-flag matched on transcript even if ASR was poor | Treat as `URGENT` minimum; emergency instruction shown |
| LLM extraction fails | Use lexicon result only; if no flags, ask user to type symptoms; do not default to "ROUTINE" |
| Retrieval empty | State no matching standing order; recommend conservative referral |

### 5.6 Care-note rules (FR-MIX-06)
`care_note_en` includes: patient (name/age/sex if known), presenting complaint in English, verbatim quote(s) in original language where clinically ambiguous, urgency + traffic light, red flags, actions taken/recommended, guideline reference, ASR provider/model, time. Always English, always attached to the original mixed transcript.

---

## 6. ASR architecture

### 6.1 Provider interface (single registry for app *and* evaluation)
```python
class ASRProvider(ABC):
    name: str; default_model: str
    def available(self) -> tuple[bool, str]: ...
    def _transcribe(self, audio_path: str, language: Optional[str]) -> ASRResult: ...
    def transcribe(...)  # times the call, converts exceptions into ASRResult(error=…)
@dataclass
class ASRResult: text, provider, model, language_hint, latency_ms, error, raw
```
(This is the existing `asr/base.py` design; Core adds a fallback runner and metrics.)

### 6.2 Providers (config, not requirements)
| Provider | Status in repo | Notes |
|---|---|---|
| `sahara` (Intron Sahara 2.5) | implemented; product default in challenge | `use_language_asr_input` map `{ha,yo,ig,pcm,en}`; API: `POST https://infer.voice.intron.io/file/v1/upload/sync`; key `SAHARA_API_KEY`/`INTRON_API_KEY`; commercial terms OQ-05 |
| `openai` (`gpt-4o-transcribe`, `whisper-1`) | implemented | hint map `{ha,yo,ig,en}`; **no `pcm` hint** (sent as none) |
| `gemini` | implemented | language named in prompt |
| `mms` (Meta MMS-1B) | implemented (local) | open-source/offline option; slow in tests (≈33 s/clip); lang map `{hau,yor,ibo,eng,pcm}` |
| Google Chirp/USM | planned in challenge PRD; not implemented | optional |

### 6.3 Selection and fallback
```
chain = [config.ASR_DEFAULT_PROVIDER] + config.ASR_FALLBACK_ORDER (dedupe, skip unavailable)
for p in chain: r = p.transcribe(audio, lang_hint); if r.ok and r.text.strip(): return r(with attempts[])
return error ASR_FAILED (all attempts listed)
```
- `language_hint = None` in MIXED mode and for `pcm` where a provider lacks support.
- Per-language overrides in config (e.g., if eval shows provider B beats A for `ig`).
- Circuit breaker: after N consecutive failures a provider is skipped for T seconds.
- **User-facing provider picker is removed** from the care flow (as done in the last CodeSwitch commit); provider choice is operational config. A reviewer-only compare view may exist (`/admin/eval`).

### 6.4 Audio handling
Accept `webm/opus`, `mp4/aac`, `wav`, `ogg`, `mp3`; transcode to 16 kHz mono WAV in the Engine when a provider requires it; limits 120 s / 10 MB; temp files in a private dir deleted in `finally`; the API deletes stored audio after transcription unless the patient consent flag is set.

### 6.5 Latency budgets
| Stage | Target (p95) |
|---|---|
| Upload (≤ 60 s clip, 3G-ish) | ≤ 5 s |
| ASR | ≤ 10 s (observed means: OpenAI 2.9 s, Sahara 5.8 s on one clip) |
| Extract + retrieve + recommend | ≤ 12 s |
| TTS first byte | ≤ 3 s |

---

## 7. Red-flag lexicon and phrase bank

### 7.1 Why this is separate from the LLM
In the current code the multilingual `URGENT_KEYWORDS` list only influences the **length/tone of chat replies** (`multilingual.py`, `main.py`) and uses raw substring matching; it never feeds the final triage urgency, and it ignores diacritics (`"aya n fo"`, `"mi ko le jade"` are stored without tone marks). Core replaces it with a tested layer (FR-TRI-03).

### 7.2 Design
```
packages/i18n/redflags/
  lexicon.json          [{id, severity, category, patterns:{en:[], ha:[], yo:[], ig:[], pcm:[], mixed:[]}, notes, reviewedBy, reviewedAt}]
  phrasebank.json       {EMERGENCY_GENERIC:{en,ha,yo,ig,pcm}, REFER_NOW:{…}, CALL_FACILITY:{…}, …}
```
Matching rules:
1. Normalise: Unicode NFKD → strip combining marks for matching only; lowercase; collapse spaces; map common spelling variants (`ẹ→e`, `ọ→o`, `ṣ→s`; Igbo `ị→i`, `ụ→u`, `ọ→o`, `ṅ→n`).
2. Token-aware regex with word boundaries; allow ≤1 edit for tokens > 5 chars (typos/ASR errors).
3. Patterns may be **language-agnostic keyword sets** that match across mixed sentences (e.g., `{chest, zuciya, aya, obi, heart} within 4 tokens of {pain, ciwo, dun, mgbu, dey pain}`).
4. Negation guard: simple negation windows ("no chest pain", "ba ciwon kirji", "kò sí") reduce severity from flag to `watch` but **never** below the LLM urgency; negation errors fail safe toward flagging.
5. Apply to transcript **and** extracted symptoms **and** manual context.

### 7.3 Initial categories (to be clinician-reviewed; not a medical authority)
Breathing difficulty · chest pain · convulsions/seizure · unconsciousness/unresponsiveness · severe/heavy bleeding (incl. postpartum, pregnancy bleeding) · severe headache with stiff neck/confusion · stroke signs (face droop, weakness, speech) · severe abdominal pain with rigidity · high fever in newborn/young infant · inability to feed/drink (child) · severe dehydration signs · severe burns/trauma · poisoning/overdose · suicidal statements · obstetric danger signs (convulsions in pregnancy, reduced fetal movement, severe headache/visual disturbance). Final list and severity mapping require sign-off from the clinical governor (OQ-03) and must align with the CHEW/CHO standing-order danger-sign sections.

### 7.4 Severity → floor
| Lexicon severity | Floor |
|---|---|
| `EMERGENCY` | `EMERGENCY` |
| `URGENT` | `URGENT` |
| `WATCH` | `REFER` (never ROUTINE/MONITOR when a watch flag is present with symptoms) |

### 7.5 Static emergency content
When final traffic light is RED the UI shows `phrasebank.EMERGENCY_*` in the reply language **and** English, with the instruction to go to the nearest facility/call local emergency contact. This text never goes through an LLM or translation API. The same file is bundled in the PWA for offline use (FR-OFF-03).

---

## 8. Cross-language consultation (FR-LANG-10, P1)

| Mode | Mechanism |
|---|---|
| All participants share a language | no translation |
| CHW (Hausa) ↔ clinician (English) | per-viewer language; translate-on-broadcast; cache in `Chat.translations` |

Rules: author text is stored as typed/spoken; translations are labelled "translated from Hausa · view original"; clinical numbers/doses are never translated by the LLM (regex-protected tokens); the translation call is separate from triage and must not alter `triageData`; translation failure shows the original with a notice.

---

## 9. Evaluation (what "good" means, how it is measured)

### 9.1 Datasets
| Set | Content | Source | Owner |
|---|---|---|---|
| `mixed-asr` | Code-switched clips with reference transcripts, labelled language pair, device, noise | Intron AfriSwitchCare (HF; access required), AfriSwitch, own consented clips | eval/ |
| `mixed-triage` | Mixed utterances + gold urgency + gold referral + gold symptoms | Clinician-authored | eval/ |
| `redflag-recall` | Positive/negative phrases per language & mixed | Native speakers + clinician review | packages/i18n |
| `retrieval` | Symptom phrase → expected NSO code | Clinician-authored | eval/ |
| `golden-baseline` | Stored baseline messages | repo history | eval/ |

### 9.2 Metrics
WER/CER (normalised + raw, per language & condition), latency (p50/p95), **downstream preservation** (urgency match, referral intent, symptom overlap), red-flag recall/precision, retrieval hit@3, reply-language correctness (mirror accuracy), TTS success rate.

### 9.3 Gates
| Gate | Threshold (proposed) | Blocks |
|---|---|---|
| Red-flag recall per language incl. mixed | ≥ 98 % | release |
| Red-flag false-positive rate | ≤ 15 % (tuned; safe side) | warning |
| Downstream urgency preservation (mixed set) | ≥ 90 % | release |
| Normalised WER regression vs last release | ≤ +2 pts any language | release |
| Retrieval hit@3 | ≥ 85 % | warning |
| Reply-language mirror accuracy | ≥ 90 % | warning |
| No-LLM-lowering property test | 100 % | release |

Dataset sizes: minimum 30 clips per language pair and 50 phrases per language for the red-flag set *(proposed)*; below that, results are reported as **indicative**, not claims.

### 9.4 Reporting
`eval/report.py` produces markdown + CSV (per provider × language × condition) and a pros/cons summary; nightly CI runs a fixed 20-clip smoke set (cost-capped); full runs are manual.

### 9.5 Privacy for evaluation audio
Collected only with explicit consent (FR-MIX-10); de-identified; speaker ids pseudonymised; metadata `{language_pair, domain, accent_country, device_type, noise_condition, duration_s, consent=true, speaker_id}`; stored separately from production data; deletable on request.

---

## 10. Implementation notes (from current code)

| Existing asset | Reuse | Change |
|---|---|---|
| `aidcare_pipeline/asr/*` | yes | add fallback runner, circuit breaker, metrics; move into stateless Engine API `/v1/asr` |
| `multilingual.py` language instructions | declared mode | add mixed-mode prompts; split red-flag lexicon out |
| `tts_service.py` (Azure → OpenAI) | yes | add cache, length split, provider order config; expose `/v1/tts` |
| `apps/web/lib/triage/*` + `components/triage/*` | yes | merge with CodeSwitch page; make `VoiceInput`, `useSpeech`, `<TriageResult>` shared |
| `apps/web/pages/codeswitch.tsx` + `apps/triage/app/page.tsx` | extract | delete after merge into `/triage` and consultation chat |
| `benchmark/*` (+ `aidcare-codeswitch` repo) | yes | relocate to `eval/`; same registry |
| `naija_*` endpoints | logic reused | replaced by `/v1/triage/turn` with `language_setting` |
