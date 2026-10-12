# Engine v1 — build with the REPO ROOT as context:  docker build -f services/engine/Dockerfile .
FROM python:3.11-slim-bookworm AS build

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app PIP_NO_CACHE_DIR=1
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng poppler-utils libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# INSTALL_ML=true only if you enable the optional local MMS speech model (torch). The lexical knowledge base needs no ML libraries,
# and Sahara / OpenAI / Gemini are API-based, so the default image stays small.
ARG INSTALL_ML=false
COPY services/engine/requirements.txt services/engine/requirements-ml.txt ./
RUN pip install --upgrade pip \
    && if [ "$INSTALL_ML" = "true" ]; then pip install torch --index-url https://download.pytorch.org/whl/cpu && pip install -r requirements-ml.txt; fi \
    && pip install -r requirements.txt

COPY services/engine/aidcare_pipeline ./aidcare_pipeline
COPY packages/i18n/redflags ./i18n/redflags

# Knowledge base: built in a SEPARATE stage so the raw source texts never land in the runtime image's layers — only the built
# index (/app/kb) is copied across. The full-text extracts are NOT in git (licence permission unverified, docs/14 A1): the deploy
# supplies data/knowledge/raw/*.txt in the build context (never the PDFs in raw/dl, see .gcloudignore / .dockerignore).
# REQUIRE_FULLTEXT=true makes the build fail instead of silently shipping the weaker summary-only index.
COPY services/engine/data/source_documents ./services/engine/data/source_documents
COPY services/engine/data/medical/idsr_all_diseases_combined ./services/engine/data/medical/idsr_all_diseases_combined
COPY data/knowledge ./data/knowledge
ARG REQUIRE_FULLTEXT=false
RUN python -m aidcare_pipeline.kb.build --repo-root /app --out /app/kb \
    && if [ "$REQUIRE_FULLTEXT" = "true" ] && ! grep -q '"fulltext' /app/kb/kb_manifest.json; then echo "REQUIRE_FULLTEXT set but no full-text sources were found in data/knowledge/raw" >&2; exit 1; fi

FROM python:3.11-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app PIP_NO_CACHE_DIR=1
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng poppler-utils libgomp1 \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /usr/local /usr/local
COPY --from=build /app/aidcare_pipeline ./aidcare_pipeline
COPY --from=build /app/i18n ./i18n
COPY --from=build /app/kb ./kb
ENV REDFLAG_LEXICON_PATH=/app/i18n/redflags/lexicon.json \
    RULES_PATH=/app/i18n/redflags/rules.json \
    PHRASEBANK_PATH=/app/i18n/redflags/phrasebank.json \
    KB_LEXICAL_DIR=/app/kb

RUN useradd --create-home --uid 10001 app && chown -R app /app
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('PORT','8080'))"
# --factory: configuration is validated at startup; the process refuses to boot without ENGINE_INTERNAL_KEY.
# HOST=:: on hosts whose private network is IPv6 (Railway); "::" also accepts IPv4 on Linux.
CMD ["sh", "-c", "exec uvicorn aidcare_pipeline.v1.app:create_app --factory --host ${HOST:-0.0.0.0} --port ${PORT:-8080}"]
