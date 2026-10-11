"""OCR for patient documents (FR-PAT-06). Stateless: bytes in, text out.

PDFs that already carry a text layer (most lab printouts and letters) are read EXACTLY with poppler's pdftotext: recognition
can misread a digit in a lab value, the text layer cannot. Only pages without text are rendered and OCR'd with Tesseract."""
from __future__ import annotations

import io
import subprocess

_MIN_PAGE_CHARS = 40          # a page with less text than this is treated as a scan


def _pdf_text_pages(data: bytes) -> list[str] | None:
    try:
        out = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", "-", "-"], input=data, capture_output=True, timeout=60, check=True).stdout
    except Exception:  # noqa: BLE001  (poppler missing or broken PDF: fall back to OCR)
        return None
    pages = out.decode("utf-8", "ignore").split("\f")
    return pages[:-1] if pages and not pages[-1].strip() else pages


def ocr_bytes(data: bytes, mime: str, provider_mode: str = "real") -> dict:
    if provider_mode == "fake":
        text = data[5:].decode("utf-8", "ignore").strip() if data.startswith(b"FAKE:") else "Hb 9.1 g/dL (low)"
        return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "fake-ocr"}
    if mime == "application/pdf":
        pages = _pdf_text_pages(data)
        if pages and all(len(p.strip()) >= _MIN_PAGE_CHARS for p in pages):
            text = "\n\n".join(p.strip() for p in pages).strip()
            return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "pdf-text"}
    try:
        import pytesseract  # lazy
        from PIL import Image
        if mime == "application/pdf":
            from pdf2image import convert_from_bytes
            layer = _pdf_text_pages(data) or []
            imgs = convert_from_bytes(data, fmt="png", thread_count=2)
            # keep exact text where a page has it; OCR only the scanned pages
            text = "\n\n".join((layer[i].strip() if i < len(layer) and len(layer[i].strip()) >= _MIN_PAGE_CHARS else pytesseract.image_to_string(p, lang="eng"))
                               for i, p in enumerate(imgs))
            text = text.strip()
            return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "pdf-text+tesseract" if layer else "tesseract"}
        else:
            text = pytesseract.image_to_string(Image.open(io.BytesIO(data)), lang="eng")
        text = text.strip()
        return {"text": text, "status": "COMPLETED" if text else "COMPLETED_EMPTY", "provider": "tesseract"}
    except Exception as e:  # noqa: BLE001
        return {"text": "", "status": "FAILED", "provider": "tesseract", "error": f"{type(e).__name__}: {e}"[:300]}
