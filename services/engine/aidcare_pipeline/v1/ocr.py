"""OCR for patient documents (FR-PAT-06). Stateless: bytes in, text out. Real mode uses Tesseract (+pdf2image for PDFs)."""
from __future__ import annotations

import io


def ocr_bytes(data: bytes, mime: str, provider_mode: str = "real") -> dict:
    if provider_mode == "fake":
        text = data[5:].decode("utf-8", "ignore").strip() if data.startswith(b"FAKE:") else "Hb 9.1 g/dL (low)"
        return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "fake-ocr"}
    try:
        import pytesseract  # lazy
        from PIL import Image
        if mime == "application/pdf":
            from pdf2image import convert_from_bytes
            pages = convert_from_bytes(data, fmt="png", thread_count=2)
            text = "\n\n".join(pytesseract.image_to_string(p, lang="eng") for p in pages)
        else:
            text = pytesseract.image_to_string(Image.open(io.BytesIO(data)), lang="eng")
        text = text.strip()
        return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "tesseract"}
    except Exception as e:  # noqa: BLE001
        return {"text": "", "status": "FAILED", "provider": "tesseract", "error": f"{type(e).__name__}: {e}"[:300]}
