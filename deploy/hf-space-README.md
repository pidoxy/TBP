---
title: AidCare CodeSwitch Engine
emoji: 🎙️
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 8080
pinned: false
short_description: Code-switch ASR + agentic CHW triage engine (FastAPI)
---

# AidCare CodeSwitch — Engine

FastAPI engine for **AidCare CodeSwitch** (MLC × Intron Agentic Voice AI Challenge).
Provides code-switch ASR (`/asr/*`), agentic CHW triage (`/naija/*`), and TTS
(`/tts/*`) over the Nigerian national standing orders (FAISS RAG).

Built from the repo `Dockerfile` (uvicorn on port 8080). Provider API keys are set
as **Space secrets**, never committed.

> This README's front-matter is the Hugging Face Space config. Copy it as `README.md`
> at the root of the Space repo (alongside the engine files) — see `DEPLOY_FREE.md`.
