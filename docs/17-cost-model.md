# 17 — Cost model (pilot → 1 million users)

**Status 2026-10-11.** Estimates, not quotes. Unit prices are from third-party aggregators that agree with each other; confirm them on
OpenAI's, Google Cloud's, Neon's and Resend's own pricing pages before budgeting. Token counts are engineering estimates from the
current prompts (they should be replaced with measured averages once real traffic exists: the engine already records model ids).

## 1. Unit prices used

| Item | Price |
|---|---|
| gpt-5.6-luna (LLM, extraction + recommendation, since 2026-10-11) | $0.20 / 1M input tokens, $1.20 / 1M output tokens (output includes its "low" reasoning tokens) |
| gpt-4o-mini (automatic fallback only) | $0.15 / 1M input tokens, $0.60 / 1M output tokens |
| gpt-4o-mini-transcribe (voice in) | ≈ $0.003 / minute |
| gpt-4o-mini-tts (read-aloud) | ≈ $0.015 / minute (sources disagree; the least certain figure) |
| Cloud Run, request-based | ≈ $0.000024 / vCPU-s, $0.0000025 / GiB-s, $0.40 / 1M requests; free each month: 180k vCPU-s, 360k GiB-s, 2M requests |
| Neon Launch | $0.106 / CU-hour (1 CU = 1 vCPU + 4 GB), $0.35 / GB-month; scales to zero |
| Resend | Free 3k/month; Pro $20 (50k); Scale $90 (100k) … $650 (1M) |
| Egress to Africa | ≈ $0.12 / GB |

## 2. Cost of one triage

| Part | Estimate |
|---|---|
| LLM: symptom extraction (measured $0.00019 each, eval/language) + recommendation (~2.5k in / ~1k out incl. reasoning) | **$0.002** |
| Follow-up questions | $0 (deterministic phrase bank, no model call) |
| Compute: API + engine sidecar, ~7 s per turn | ≈ $0.0002 at scale (instances serve up to 80 requests at once while waiting on the model) |
| Database writes (~20 KB per consultation incl. audit) + egress | ≈ $0.00005 |
| **Text triage total** | **≈ $0.0022** |
| Voice in (two ~30 s clips) | + $0.003 |
| Spoken reply (~30 s) | + $0.0075 (≈ $0 for public triage once static phrases are cached, §5) |
| **Voice-in + spoken-out triage** | **≈ $0.0127** |

A clinical-support turn is ≈ $0.003 (more evidence passages, longer answer).

**Why the dearer model:** gpt-4o-mini understood Hausa, Yoruba, Igbo and mixed speech poorly (eval/language: symptom recall 0.54,
red-flag accuracy 0.75); gpt-5.6-luna scored 0.97 / 1.00 for about $0.001 more per triage. Turns are slower (≈ 7–12 s triage,
8–17 s clinical, was 4–8 s); lowering its reasoning setting to "none" cut Yoruba red-flag accuracy to 0.75, so it stays at "low".

## 3. One million users

"Users" are people who can use AidCare; what drives cost is **triages per month**. Three scenarios, with half of triages using voice and
read-aloud (Nigeria's low-literacy users make voice likely):

| Scenario | Triages / month | Text-only | 50 % voice + spoken | Platform (DB, email, hosting) | **Monthly total** | Per user / month |
|---|---|---|---|---|---|---|
| Light: 10 % active, 2 each | 200,000 | $440 | $1,490 | $150–250 | **≈ $1.6k–1.7k** | $0.0017 |
| Moderate: 30 % active, 3 each | 900,000 | $1,980 | $6,700 | $250–450 | **≈ $7k–7.2k** | $0.007 |
| Heavy: every user, 4 each | 4,000,000 | $8,800 | $29,800 | $500–900 | **≈ $30k–31k** | $0.030 |

Platform line: Neon compute $80–300 (busy database most of the day) + storage growing ~$7/month per million triages kept; Resend $90–650
depending on sign-ups and invites (public triage sends no email); Vercel Pro $20 (commercial use); Cloud Build / registry ≈ $1.

**Read-aloud is the largest single cost** (≈ 60 % of the per-triage total in the voice scenarios), then voice transcription, then the
LLM. The AI provider bill, not hosting, dominates at every scale: Google Cloud is ≈ 2–5 % of the total.

## 4. What already limits cost (built)

| Control | Where |
|---|---|
| Hard instance cap (`MAX_INSTANCES`, 1 for the pilot) and scale-to-zero, request-based billing | deploy/gcp/service.template.yaml |
| Idle live connections paused in the browser (hidden 1 min / idle 10 min) and dropped by the server after 15 min | apps/web/lib/useRoom.ts, services/api/src/realtime/ws.ts |
| One batched session check per 30 s for all sockets (was one query per socket every 5 s) | services/api/src/realtime/ws.ts |
| Public triage: per-IP limit and **global daily AI cap**, shared across instances in Postgres | services/api/src/modules/public.ts, lib/quota.ts |
| **Per-organisation daily AI cap** (emergencies still answered by the rules) | services/api/src/modules/turns.ts |
| Budget alerts at 10/50/90/100 % and an automatic **hard stop** that closes public access | deploy/gcp/05-budget.sh, budget-guard/ |
| OpenAI monthly hard limit | owner sets it in the OpenAI dashboard (Settings → Limits) |

## 5. Before scaling past the pilot (not built yet)

1. **Cache read-aloud audio for static text.** Public triage speaks only fixed phrase-bank sentences: generate each once per language
   and serve the file. Removes most TTS cost for the public path.
2. **Multi-instance live updates.** socket.io rooms are per instance; with more than one instance, add the Redis adapter (Memorystore
   or Upstash) or keep `sessionAffinity` and accept that cross-instance participants refresh. The quota counters are already shared.
3. **Raise `MAX_INSTANCES` deliberately** (each instance ≈ 10 turns/second at 80 concurrent; the heavy scenario peaks at ~20/s → 2–4).
4. **OpenAI usage tier** high enough for peak tokens per minute; Batch API is not suitable (users wait for answers).
5. **Data retention**: archive consultations older than N months to object storage to keep Neon storage flat.
6. **Measure**: record tokens and audio seconds per turn and replace the estimates in §2 with real averages.
