from __future__ import annotations

import io
import re
import textwrap
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from pypdf import PdfReader, PdfWriter
from reportlab.lib.colors import HexColor, black, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas


ROOT = Path(__file__).resolve().parents[1]
SOURCE_PDF = Path("/Users/mac/Downloads/AidCare-PRD.pdf")
TMP = ROOT / "tmp" / "pdfs" / "aidcare-definitive"
ASSETS = TMP / "assets"
OUTPUT = ROOT / "output" / "pdf" / "AidCare-Definitive-Product-Requirements.pdf"
APPENDIX_PDF = TMP / "original-design-chapter.pdf"

MAY_COMMIT = "7e1053beaa4a5b19158f5526633c3ad5f5e034d5"
JUNE_COMMIT = "ac3f122d25399d8da42f3f567f53995ac3ba5fd9"

PAGE_W, PAGE_H = A4
MARGIN = 50
TEXT = HexColor("#202020")
MUTED = HexColor("#686868")
LINE = HexColor("#D9D6CE")
HEADER_FILL = HexColor("#F1F0ED")
BLUE = HexColor("#2E76D0")
RED = HexColor("#B42318")


def setup() -> None:
    ASSETS.mkdir(parents=True, exist_ok=True)
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    pdfmetrics.registerFont(TTFont("Arial", "/System/Library/Fonts/Supplemental/Arial.ttf"))
    pdfmetrics.registerFont(TTFont("Arial-Bold", "/System/Library/Fonts/Supplemental/Arial Bold.ttf"))
    pdfmetrics.registerFont(TTFont("NewYork", "/System/Library/Fonts/NewYork.ttf"))


def font(size: int, bold: bool = False):
    path = "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf"
    return ImageFont.truetype(path, size)


def draw_button(d: ImageDraw.ImageDraw, box: tuple[int, int, int, int], label: str) -> None:
    d.rounded_rectangle(box, radius=5, fill="#EFEFEF", outline="#888888", width=2)
    f = font(22)
    x1, y1, x2, y2 = box
    b = d.textbbox((0, 0), label, font=f)
    d.text(((x1 + x2 - (b[2] - b[0])) / 2, (y1 + y2 - (b[3] - b[1])) / 2 - 2), label, fill="#111111", font=f)


def ui_canvas(height: int = 980) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGB", (1400, height), "white")
    return im, ImageDraw.Draw(im)


def ui_welcome() -> Path:
    im, d = ui_canvas(900)
    title = font(52, True)
    body = font(28)
    d.text((700, 310), "Welcome to AidCare", anchor="mm", fill="#111111", font=title)
    d.text((700, 380), "Your AI Medical Assistant for Triage", anchor="mm", fill="#222222", font=body)
    draw_button(d, (500, 440, 900, 520), "Start New Triage Session")
    p = ASSETS / "original-welcome.png"
    im.save(p)
    return p


def draw_triage_header(d: ImageDraw.ImageDraw) -> None:
    d.text((700, 70), "AidCare Triage", anchor="mm", fill="#111111", font=font(46, True))


def ui_ready(state: str, message: str = "") -> Path:
    im, d = ui_canvas(720)
    draw_triage_header(d)
    d.rounded_rectangle((250, 135, 1150, 300), radius=6, fill="white", outline="#CCCCCC", width=2)
    label = {
        "prompt": "Enable Mic & Start",
        "ready": "Start Recording",
        "recording": "Stop Recording",
        "denied": "Mic Denied - Check Settings",
        "loading": "Start Recording",
    }[state]
    draw_button(d, (300, 180, 610 if state != "denied" else 730, 240), label)
    if state == "recording":
        d.text((300, 267), "Recording...", fill="#222222", font=font(22))
    if state == "loading":
        d.text((700, 355), "Loading...", anchor="mm", fill="#222222", font=font(24))
    if message:
        d.text((300, 270), message, fill="#B26A00" if state == "denied" else "#222222", font=font(20))
    p = ASSETS / f"original-{state}.png"
    im.save(p)
    return p


def ui_result() -> Path:
    im, d = ui_canvas(1600)
    draw_triage_header(d)
    d.rounded_rectangle((250, 135, 1150, 260), radius=6, fill="white", outline="#CCCCCC", width=2)
    draw_button(d, (300, 170, 570, 230), "Start Recording")
    d.rounded_rectangle((250, 300, 1150, 1430), radius=6, fill="white", outline="#EEEEEE", width=2)
    x = 285
    d.text((x, 345), "Triage Results", fill="#111111", font=font(39, True))
    d.text((x, 420), "Transcript Snippet (Click to expand)", fill="#111111", font=font(23, True))
    d.rounded_rectangle((x, 460, 1090, 570), radius=3, fill="#F9F9F9", outline="#DDDDDD")
    d.text((x + 18, 490), "Example transcript from the recorded conversation.", fill="#222222", font=font(22))
    d.text((x, 620), "Extracted Symptoms:", fill="#111111", font=font(23, True))
    d.text((530, 620), "example symptom, second symptom", fill="#222222", font=font(23))
    d.text((x, 690), "Recommendation:", fill="#111111", font=font(30, True))
    d.rectangle((x, 745, x + 6, 1325), fill="#0070F3")
    y = 755
    d.text((x + 28, y), "Urgency Level:", fill="#111111", font=font(23, True))
    d.text((x + 245, y), "Urgent", fill="#C00000", font=font(23, True))
    y += 70
    d.text((x + 28, y), "Summary of Findings:", fill="#111111", font=font(23, True))
    d.text((x + 310, y), "Example summary of the recorded conversation.", fill="#222222", font=font(22))
    y += 82
    d.text((x + 28, y), "Recommended Actions for CHW:", fill="#111111", font=font(25, True))
    y += 55
    d.text((x + 60, y), "1. Example action from the response.", fill="#222222", font=font(22))
    y += 82
    d.text((x + 28, y), "Important Notes:", fill="#111111", font=font(25, True))
    y += 55
    d.text((x + 60, y), "- Example note for the health worker.", fill="#222222", font=font(22))
    y += 82
    d.text((x + 28, y), "Key Guideline References:", fill="#111111", font=font(23, True))
    d.text((x + 345, y), "Example source reference", fill="#222222", font=font(22))
    draw_button(d, (250, 1470, 620, 1535), "Start New Triage Session")
    p = ASSETS / "original-results.png"
    im.save(p)
    return p


def ui_error() -> Path:
    im, d = ui_canvas(760)
    draw_triage_header(d)
    d.rounded_rectangle((250, 135, 1150, 260), radius=6, fill="white", outline="#CCCCCC", width=2)
    draw_button(d, (300, 170, 570, 230), "Start Recording")
    d.rectangle((250, 315, 1150, 410), fill="white", outline="#D00000", width=2)
    d.text((275, 346), "Error:", fill="#C00000", font=font(22, True))
    d.text((360, 346), "Example processing error.", fill="#C00000", font=font(22))
    draw_button(d, (250, 465, 620, 530), "Start New Triage Session")
    p = ASSETS / "original-error.png"
    im.save(p)
    return p


def build_ui_assets() -> dict[str, Path]:
    return {
        "welcome": ui_welcome(),
        "prompt": ui_ready("prompt", 'Microphone access is needed. Click "Start Recording" to request permission.'),
        "ready": ui_ready("ready"),
        "recording": ui_ready("recording"),
        "loading": ui_ready("loading"),
        "denied": ui_ready("denied", "Microphone permission was denied. Enable it in browser settings and reload."),
        "results": ui_result(),
        "error": ui_error(),
    }


def page_header(c: canvas.Canvas, section: str) -> None:
    c.setFillColor(MUTED)
    c.setFont("Arial", 8)
    c.drawString(MARGIN, PAGE_H - 30, "AidCare Product Requirements Document")
    c.drawRightString(PAGE_W - MARGIN, PAGE_H - 30, section)


def heading(c: canvas.Canvas, text: str, y: float, size: int = 22) -> float:
    c.setFillColor(TEXT)
    c.setFont("NewYork", size)
    c.drawString(MARGIN, y, text)
    return y - size - 12


def subheading(c: canvas.Canvas, text: str, y: float, size: int = 13) -> float:
    c.setFillColor(TEXT)
    c.setFont("Arial-Bold", size)
    c.drawString(MARGIN, y, text)
    return y - size - 8


def paragraph(c: canvas.Canvas, text: str, y: float, width: float = PAGE_W - 2 * MARGIN, size: int = 10.3, leading: float = 14.2) -> float:
    chars = max(38, int(width / (size * 0.52)))
    c.setFillColor(TEXT)
    c.setFont("Arial", size)
    for line in textwrap.wrap(text, width=chars, break_long_words=False, break_on_hyphens=False):
        c.drawString(MARGIN, y, line)
        y -= leading
    return y - 5


def bullet(c: canvas.Canvas, text: str, y: float, size: int = 10.1) -> float:
    width = PAGE_W - 2 * MARGIN - 18
    chars = max(35, int(width / (size * 0.52)))
    lines = textwrap.wrap(text, width=chars, break_long_words=False, break_on_hyphens=False)
    c.setFont("Arial", size)
    c.setFillColor(TEXT)
    c.drawString(MARGIN + 3, y, "-")
    for idx, line in enumerate(lines):
        c.drawString(MARGIN + 18, y, line)
        y -= 13.7
    return y - 3


def figure(c: canvas.Canvas, path: Path, x: float, y_top: float, width: float, height: float, caption: str) -> float:
    c.setStrokeColor(LINE)
    c.rect(x, y_top - height, width, height, stroke=1, fill=0)
    c.drawImage(str(path), x + 1, y_top - height + 1, width=width - 2, height=height - 2, preserveAspectRatio=True, anchor="c")
    c.setFillColor(MUTED)
    c.setFont("Arial", 8.5)
    c.drawString(x, y_top - height - 13, caption)
    return y_top - height - 26


def table(c: canvas.Canvas, headers: list[str], rows: list[list[str]], y: float, widths: list[float], font_size: float = 8.1) -> float:
    x = MARGIN
    header_h = 30
    c.setFillColor(HEADER_FILL)
    c.setStrokeColor(LINE)
    c.rect(x, y - header_h, sum(widths), header_h, fill=1, stroke=1)
    xx = x
    c.setFillColor(TEXT)
    c.setFont("Arial", 8.5)
    for header, width in zip(headers, widths):
        c.drawString(xx + 7, y - 19, header)
        xx += width
        c.line(xx, y, xx, y - header_h)
    y -= header_h
    for row in rows:
        wrapped = []
        line_count = 1
        for cell, width in zip(row, widths):
            count = max(8, int((width - 14) / (font_size * 0.51)))
            lines = textwrap.wrap(cell, count, break_long_words=False, break_on_hyphens=False) or [""]
            wrapped.append(lines)
            line_count = max(line_count, len(lines))
        row_h = max(30, line_count * (font_size + 3) + 13)
        c.setFillColor(white)
        c.rect(x, y - row_h, sum(widths), row_h, fill=1, stroke=1)
        xx = x
        for lines, width in zip(wrapped, widths):
            c.setFillColor(TEXT)
            c.setFont("Arial", font_size)
            yy = y - 15
            for line in lines:
                c.drawString(xx + 7, yy, line)
                yy -= font_size + 3
            xx += width
            c.line(xx, y, xx, y - row_h)
        y -= row_h
    return y - 10


def build_original_design_chapter(assets: dict[str, Path]) -> None:
    c = canvas.Canvas(str(APPENDIX_PDF), pagesize=A4)

    page_header(c, "Original design baseline")
    y = heading(c, "3.1 Original design baseline", PAGE_H - 72, 23)
    y = paragraph(c, "The first product-specific AidCare interface appears in Engine commit 7e1053b on 21 May 2025. The earlier 5 May seed contains a generic speech-to-text README, and the 16 May revision adds transcription and symptom-extraction scripts without a product interface. This chapter records the May interface before accounts, patient records, chat, multiple languages, public triage, reports, deterministic safety rules and later visual systems were introduced.", y)
    y = subheading(c, "Original product promise", y - 4)
    y = paragraph(c, "A community health worker records a patient conversation. AidCare transcribes it, extracts symptoms, retrieves relevant material from digitised National Standing Orders and presents a recommendation. Voice is the primary input and the recommendation is the terminal output of the session.", y)
    y = subheading(c, "Evidence boundary", y - 4)
    y = paragraph(c, "The screens in this chapter are faithful reconstructions from the archived React components and global stylesheet. Button labels, information hierarchy, spacing rules and states come from the source. Example transcript and recommendation text are illustrative because the historical backend and model providers were not replayed. The reconstructed source is bundled separately with the PRD.", y)
    y = subheading(c, "Original flow", y - 4)
    rows = [
        ["1", "Welcome", "One entry action starts a new triage session."],
        ["2", "Microphone permission", "The interface checks permission and explains how to enable access."],
        ["3", "Record", "Start and stop are the only assessment controls."],
        ["4", "Process", "Stopping creates an audio blob and submits it automatically."],
        ["5", "Result or error", "The page renders structured guidance or a retryable inline error."],
        ["6", "Restart", "A new-session action clears the result and returns to recording."],
    ]
    y = table(c, ["Step", "State", "Behaviour"], rows, y, [38, 120, 337], 8.7)
    y = subheading(c, "Source references", y)
    y = paragraph(c, f"May interface: pidoxy/Engine commit {MAY_COMMIT}, aidcare-pwa/src/app. June facility interface: TheAidCare/frontend commit {JUNE_COMMIT}. These immutable commits define the visual and behavioural baselines discussed here.", y, size=9.3)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.2 Welcome and entry into triage", PAGE_H - 72, 21)
    y = paragraph(c, "The opening screen contains a heading, a one-line description and one action. There is no brand mark, navigation, account state or patient context. The layout uses browser-default controls on a white canvas with the operating-system font stack.", y)
    y = figure(c, assets["welcome"], MARGIN, y - 5, PAGE_W - 2 * MARGIN, 275, "Figure 1. Original welcome screen reconstructed from page.jsx")
    y = subheading(c, "Entry requirements", y)
    y = bullet(c, "Keep the initial decision singular. The worker either starts triage or remains on the welcome screen.", y)
    y = bullet(c, "Do not infer an organisation, patient or clinical role from this screen. Those concepts arrived in the facility platform later in May and June.", y)
    y = bullet(c, "Preserve this as the earliest voice-first concept when evaluating later navigation, authentication and workflow additions.", y)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.3 Recording states", PAGE_H - 72, 21)
    y = paragraph(c, "The triage screen centres an AidCare Triage heading above one bordered microphone panel. The button text and explanatory message change with browser permission and recording state. The historical component attempted to query microphone permission and fell back to requesting access when the browser could not report it.", y)
    gap = 12
    fig_w = (PAGE_W - 2 * MARGIN - gap) / 2
    fig_h = 145
    y1 = y - 5
    figure(c, assets["prompt"], MARGIN, y1, fig_w, fig_h, "Figure 2. Permission prompt")
    figure(c, assets["ready"], MARGIN + fig_w + gap, y1, fig_w, fig_h, "Figure 3. Ready to record")
    y2 = y1 - fig_h - 45
    figure(c, assets["recording"], MARGIN, y2, fig_w, fig_h, "Figure 4. Recording")
    figure(c, assets["loading"], MARGIN + fig_w + gap, y2, fig_w, fig_h, "Figure 5. Processing")
    y = y2 - fig_h - 44
    y = subheading(c, "Interaction contract", y)
    y = bullet(c, "Start requests a microphone stream. A denied or missing device produces a local explanation and does not send an assessment.", y)
    y = bullet(c, "Stop closes the media recorder, creates a WebM audio blob and immediately calls the processing endpoint.", y)
    y = bullet(c, "While processing, the recorder is disabled and a plain Loading message appears below it.", y)
    y = bullet(c, "A failed request keeps the recorded blob available in memory for a possible retry, although this first interface exposes only a new-session action after the error.", y)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.4 Recommendation screen", PAGE_H - 72, 21)
    y = paragraph(c, "A successful response appears below the recorder on the same page. The structure mirrors the first engine response. The transcript and extracted symptoms provide traceability, while the recommendation groups urgency, findings, actions, notes and guideline references.", y)
    y = figure(c, assets["results"], 105, y - 5, PAGE_W - 210, 475, "Figure 6. Original result hierarchy reconstructed from RecommendationDisplay.jsx")
    y = subheading(c, "Result anatomy", y)
    y = bullet(c, "Transcript snippet is collapsible and scrolls when its content exceeds the fixed preview height.", y)
    y = bullet(c, "Symptoms appear as a comma-separated list before the recommendation.", y)
    y = bullet(c, "Urgency becomes red only when its text contains urgent or emergency. Other values use the original blue accent.", y)
    y = bullet(c, "CHW actions use a numbered list. Important notes use bullets. Guideline references are displayed as a semicolon-separated line.", y)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.5 Errors and recovery", PAGE_H - 72, 21)
    y = paragraph(c, "The first interface distinguishes local microphone errors from backend processing failures. Permission denial appears beneath the recorder in orange. Processing errors appear in a red bordered region and expose a new-session action. No urgency or fallback guidance is fabricated when the request fails.", y)
    gap = 14
    fig_w = (PAGE_W - 2 * MARGIN - gap) / 2
    y = figure(c, assets["denied"], MARGIN, y - 5, fig_w, 205, "Figure 7. Permission denied")
    figure(c, assets["error"], MARGIN + fig_w + gap, y + 218, fig_w, 205, "Figure 8. Processing error")
    y -= 18
    y = subheading(c, "Historical limitations", y)
    rows = [
        ["Safety", "No deterministic red-flag floor, static emergency path or conservative no-match result."],
        ["Identity", "No organisation, authenticated user, role, patient or consultation record."],
        ["Input", "Audio only. No typed alternative, transcript correction or manual context before submission."],
        ["Language", "English interface and response structure. No declared-language or mixed-language setting."],
        ["Continuity", "No saved history, resume, escalation, review state, report or referral note."],
        ["Accessibility", "Default controls provide a baseline, but focus, screen-reader messaging and non-colour urgency cues are unspecified."],
    ]
    table(c, ["Area", "Original limitation"], rows, y, [95, 400], 8.4)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.6 Visual and interaction specification", PAGE_H - 72, 21)
    rows = [
        ["Canvas", "White background, no decorative imagery, no persistent navigation."],
        ["Typography", "System sans-serif stack. Browser heading hierarchy provides most visual structure."],
        ["Content width", "Triage content is centred and capped at 800 pixels with 20 pixels of page padding."],
        ["Recorder", "One bordered panel, 1-pixel light grey border, 5-pixel corner radius and 10-pixel internal padding."],
        ["Buttons", "Browser-native grey controls with text labels. Welcome action is larger through inline padding and font size."],
        ["Result", "Light grey border, 15-pixel padding, 5-pixel radius. Recommendation uses a 3-pixel blue left rule."],
        ["Urgency", "Red text for labels containing urgent or emergency. Blue for all other labels."],
        ["Errors", "Red text and border for processing errors. Orange text for microphone denial."],
        ["Responsive behaviour", "The 800-pixel maximum and auto margins adapt to narrow screens, but touch target and sticky-control rules are absent."],
    ]
    y = table(c, ["Element", "Original rule"], rows, y, [110, 385], 8.6)
    y = subheading(c, "Preservation decision", y - 2)
    y = paragraph(c, "The visual treatment is a historical baseline rather than the current design system. Preserve the voice-first entry, the visibility of transcript and source information, the direct restart path and the separation of actions from notes. Current releases may replace browser-default styling, add patient context and introduce guided questions, provided these original informational guarantees remain easy to find.", y)
    y = subheading(c, "Reconstruction note", y - 2)
    y = paragraph(c, "The figures reproduce the original layout rules and labels at a stable print size. Example clinical text is marked as illustrative and must not be interpreted as a historical model output or a treatment recommendation.", y, size=9.2)
    c.showPage()

    page_header(c, "Original design baseline")
    y = heading(c, "3.7 Evolution from original interface to Core", PAGE_H - 72, 21)
    rows = [
        ["Entry", "One welcome action", "Login, patient context and consultation mode", "Authenticated workspace plus anonymous public route"],
        ["Input", "Audio recording", "Audio, text and documents", "Text, reviewed transcript, voice, documents and guided answers"],
        ["Decision", "One generated recommendation", "Triage or clinical support", "Model output plus deterministic safety floor and review state"],
        ["Continuity", "Session memory only", "Patient and chat history", "One patient record, resumable consultation, audit and exports"],
        ["Language", "English", "English facility workflow", "English, Hausa, Yoruba, Igbo and Pidgin; mixed mode built behind a switch"],
        ["Handoff", "Displayed CHW actions", "Clinician mode and reports", "Escalation, clinician review, PDF and English referral note"],
        ["Failure", "Inline recording or request error", "Basic retry", "Typed errors, provider fallback, rule-only emergency response and static guidance"],
    ]
    y = table(c, ["Dimension", "May 2025 V1", "June 2025 platform", "October 2026 Core"], rows, y, [77, 125, 135, 158], 7.45)
    y = subheading(c, "Original-design acceptance evidence", y - 3)
    for item in [
        "Welcome state contains the original heading, description and single start action.",
        "Triage exposes prompt, permission-granted, recording, processing, result, permission-denied and request-error states.",
        "Stopping a recording initiates processing without an additional submit decision.",
        "A result exposes transcript, symptoms, urgency, findings, ordered actions, notes and guideline references.",
        "Restart clears the result and error state and returns the worker to the recorder.",
        "Current product reviews compare the redesigned workflow against these guarantees and document any intentional retirement.",
    ]:
        y = bullet(c, item, y, 9.6)
    y = subheading(c, "Product decision", y - 2)
    paragraph(c, "The May interface is the original visual baseline. The June three-repository platform remains the functional parity baseline for Core because it adds the organisation, patient, consultation and clinician workflows that define the operated product. Both baselines are required to understand AidCare accurately.", y, size=9.6)
    c.save()


def add_page_number(page, number: int, total: int):
    stream = io.BytesIO()
    c = canvas.Canvas(stream, pagesize=(float(page.mediabox.width), float(page.mediabox.height)))
    c.setFillColor(white)
    c.rect(0, 0, float(page.mediabox.width), 31, fill=1, stroke=0)
    c.setFillColor(MUTED)
    c.setFont("Arial", 7.2)
    c.drawRightString(float(page.mediabox.width) - 47, 17, f"Page {number} of {total}")
    c.save()
    stream.seek(0)
    overlay = PdfReader(stream).pages[0]
    page.merge_page(overlay)


def find_page(reader: PdfReader, heading_text: str) -> int | None:
    for idx, page in enumerate(reader.pages):
        text = page.extract_text() or ""
        if heading_text in text:
            return idx
    return None


def merge_document() -> None:
    source = PdfReader(str(SOURCE_PDF))
    original = PdfReader(str(APPENDIX_PDF))
    writer = PdfWriter()
    for page in source.pages[:7]:
        writer.add_page(page)
    for page in original.pages:
        writer.add_page(page)
    for page in source.pages[7:]:
        writer.add_page(page)

    total = len(writer.pages)
    for idx, page in enumerate(writer.pages, 1):
        add_page_number(page, idx, total)

    writer.add_metadata({
        "/Title": "AidCare Definitive Product Requirements Document",
        "/Author": "Emmanuel Idoko",
        "/Subject": "Repository-grounded product requirements with original design baseline",
    })

    original_count = len(original.pages)
    sections = [
        ("Executive summary", "1. Executive summary"),
        ("Repository and system landscape", "2. Repository and system landscape"),
        ("Version history and product evolution", "3. Version history and product evolution"),
        ("Original design baseline", None),
        ("Problem vision goals and non goals", "4. Problem, vision, goals and non-goals"),
        ("Users personas and journeys", "5. Users, personas and journeys"),
        ("Functional requirements", "6. Functional requirements by module"),
        ("Clinical engine and knowledge base", "7. Clinical engine and knowledge base requirements"),
        ("Language and code switching", "8. Language and code-switching requirements"),
        ("Architecture data model and APIs", "9. Architecture, data model and APIs"),
        ("Safety privacy and compliance", "10. Non-functional, safety, privacy and compliance requirements"),
        ("Roadmap metrics risks and appendix", "11. Roadmap, metrics, cost, risks, open questions and appendix"),
    ]
    for title, marker in sections:
        if title == "Original design baseline":
            writer.add_outline_item(title, 7)
            continue
        source_idx = find_page(source, marker) if marker else None
        if source_idx is None:
            continue
        merged_idx = source_idx if source_idx < 7 else source_idx + original_count
        writer.add_outline_item(title, merged_idx)

    with OUTPUT.open("wb") as stream:
        writer.write(stream)


def validate() -> None:
    reader = PdfReader(str(OUTPUT))
    assert len(reader.pages) == 64, len(reader.pages)
    full_text = "\n".join(page.extract_text() or "" for page in reader.pages)
    required = [
        "3.1 Original design baseline",
        "3.7 Evolution from original interface to Core",
        "Original product promise",
        "Functional requirements by module",
        "Open questions needing the owner",
    ]
    missing = [value for value in required if value not in full_text]
    if missing:
        raise RuntimeError(f"Missing required content: {missing}")
    for idx, page in enumerate(reader.pages, 1):
        box = page.mediabox
        if float(box.width) < 590 or float(box.height) < 840:
            raise RuntimeError(f"Unexpected page size on page {idx}: {box}")
    print(f"Built {OUTPUT} with {len(reader.pages)} pages")


if __name__ == "__main__":
    setup()
    ui_assets = build_ui_assets()
    build_original_design_chapter(ui_assets)
    merge_document()
    validate()
