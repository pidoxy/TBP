# Engine v1 — build with the REPO ROOT as context:  docker build -f services/engine/Dockerfile .
FROM python:3.11-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PYTHONPATH=/app PIP_NO_CACHE_DIR=1
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr tesseract-ocr-eng poppler-utils libgomp1 \
    && rm -rf /var/lib/apt/lists/*

# INSTALL_ML=false builds a small image for PROVIDER_MODE=fake (local/CI); production must use INSTALL_ML=true.
ARG INSTALL_ML=true
COPY services/engine/requirements.txt services/engine/requirements-ml.txt ./
RUN pip install --upgrade pip \
    && if [ "$INSTALL_ML" = "true" ]; then pip install torch --index-url https://download.pytorch.org/whl/cpu && pip install -r requirements-ml.txt; fi \
    && pip install -r requirements.txt

COPY services/engine/aidcare_pipeline ./aidcare_pipeline
# Knowledge-base artifacts (built in CI from data/knowledge, WP-29) and shared safety assets.
COPY services/engine/data/kb_chw ./data/kb_chw
COPY services/engine/data/kb_clinical ./data/kb_clinical
COPY packages/i18n/redflags ./i18n/redflags
ENV REDFLAG_LEXICON_PATH=/app/i18n/redflags/lexicon.json \
    PHRASEBANK_PATH=/app/i18n/redflags/phrasebank.json \
    KB_INDEX_DIR=/app/data

RUN useradd --create-home --uid 10001 app && chown -R app /app
USER app
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s CMD python -c "import urllib.request,os;urllib.request.urlopen('http://127.0.0.1:%s/health' % os.environ.get('PORT','8080'))"
# --factory: configuration is validated at startup; the process refuses to boot without ENGINE_INTERNAL_KEY.
CMD ["sh", "-c", "exec uvicorn aidcare_pipeline.v1.app:create_app --factory --host 0.0.0.0 --port ${PORT:-8080}"]
