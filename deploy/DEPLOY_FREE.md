# Free Deployment — AidCare CodeSwitch

Two services, both free:

- **Engine (FastAPI + RAG)** → **Hugging Face Spaces** (Docker, free 16 GB RAM)
- **Frontend (Next.js)** → **Vercel** (free Hobby)

The Express API is **not deployed** — the frontend proxies `/api/v1/*` straight to the
engine via a Next.js rewrite (see `apps/web/next.config.mjs`). Keys stay on the engine.

```
Browser ──(same-origin /api/v1/*)──▶ Vercel (Next.js rewrite) ──▶ HF Space (engine) ──▶ OpenAI/Gemini/Sahara
```

Prereqs: a Hugging Face account + a Vercel account. Neither CLI is authed on this
machine, so you run the auth'd steps.

---

## Part A — Engine → Hugging Face Space

### A1. Create the Space
- huggingface.co → **New Space** → SDK **Docker** → **Blank** → name e.g. `aidcare-codeswitch-engine`.
  (Visibility: Public is fine — no secrets are in the code; keys are set in A3.)

### A2. Push the engine into the Space
The Space is its own git repo. Push the **contents of `services/engine/`** to it, plus
the Space config README:

```bash
# from the monorepo root
cp deploy/hf-space-README.md services/engine/README.md   # HF Space front-matter config

cd services/engine
git init -b main
git remote add space https://huggingface.co/spaces/<your-hf-username>/aidcare-codeswitch-engine
git add -A                    # includes Dockerfile, main.py, aidcare_pipeline/, data/ (FAISS), README.md
git commit -m "Deploy AidCare CodeSwitch engine"
git push space main           # HF asks for username + an access token (huggingface.co/settings/tokens)
```

> `services/engine/.env` is git-ignored and will NOT be pushed — good. Confirm the
> FAISS KB is included: `git ls-files | grep -E "data/kb_(chw|clinical)/"` should list
> the `.faiss` + `.json` files (they're what the RAG loads at startup).

### A3. Set the secrets (Space → Settings → Variables and secrets → New secret)
- `OPENAI_API_KEY`
- `GOOGLE_API_KEY`  ← **use a freshly rotated key** (the current one is flagged as leaked)
- `SAHARA_API_KEY`  ← when you have it (voice.intron.io → Developers)

The Space rebuilds on push/secret change; the Docker build takes ~10–15 min (torch).
When it's green, note the engine URL: `https://<your-hf-username>-aidcare-codeswitch-engine.hf.space`

### A4. Verify
```bash
curl https://<...>.hf.space/health
curl https://<...>.hf.space/asr/providers/
```

> **Note (writable temp):** the engine writes audio to `temp_audio/`. If transcription
> returns a permission error on the Space, tell me — it's a one-line change to point
> the temp dir at `/tmp`.

---

## Part B — Frontend → Vercel

**Important:** `apps/web` depends on the workspace package `@aidcare/types`, so it must
be built **with the monorepo** (not from `apps/web` in isolation, or the build fails to
resolve `@aidcare/types`). Deploy from the repo root with Root Directory = `apps/web`.

### Option 1 — Vercel CLI from local (no GitHub push needed; best given your split remotes)
```bash
npm i -g vercel      # if needed
cd <monorepo root>
vercel login
vercel link          # create/link a project
# In the prompts (or later in the dashboard) set:
#   Root Directory:   apps/web
#   Framework:        Next.js   (auto-detected)
# Vercel installs the npm workspace from the root, resolving @aidcare/types.

# Set env vars (Production):
vercel env add ENGINE_ORIGIN production
#   value: https://<your-hf-username>-aidcare-codeswitch-engine.hf.space
vercel env add NEXT_PUBLIC_API_URL production
#   value: (leave EMPTY — so the browser calls same-origin /api/v1/*, which the rewrite proxies)

vercel --prod        # deploy
```

### Option 2 — Vercel dashboard (needs the monorepo on one GitHub repo)
Import the repo → **Root Directory = `apps/web`** → add the same two env vars → Deploy.
(Your remotes are split — Engine/Backend/frontend — so Option 1 is simpler unless you
push the whole monorepo to one repo first.)

### The two env vars, explained
| Var | Value | Why |
| --- | --- | --- |
| `ENGINE_ORIGIN` | the HF Space URL | server-side rewrite target (`next.config.mjs`); never exposed to the browser |
| `NEXT_PUBLIC_API_URL` | **empty** | makes the app call same-origin `/api/v1/*` → the rewrite → engine |

---

## Part C — Verify & demo

1. Open the Vercel URL `/codeswitch`.
2. Pick a language + model, upload a code-switched clip, **Run agentic triage** → transcript + referral note.
3. **Compare all ASR models** → live WER/CER table.

### Free-tier caveats
- **Cold starts.** The HF Space sleeps when idle; the first request after idle takes
  ~30–60 s. **Warm it up** (`curl .../health`) a minute before the live Aug-7 demo.
- **Keep MMS off the Space.** It's a 1 GB local model that competes with the RAG stack;
  the live compare panel already excludes it (it's benchmark-only). Don't add it here.
- **Sahara.** Until `SAHARA_API_KEY` is set, the picker shows Sahara disabled and the
  compare panel marks it unavailable — expected.

## Reality check
The required deliverable is the **demo video**, which you can record against the local
stack that's already running. A live URL is a bonus for the finalist round — nice, not
blocking. If the clock is tight, record first, deploy second.
