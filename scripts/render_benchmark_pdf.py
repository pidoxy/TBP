from __future__ import annotations

from pathlib import Path
from typing import List

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    SimpleDocTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    ListFlowable,
    ListItem,
)


ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT / "BENCHMARK_REPORT.md"
OUTPUT = ROOT / "AidCare_CodeSwitch_Benchmark_Report.pdf"


def escape_html(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
    )


def build_styles():
    base = getSampleStyleSheet()
    styles = {
        "title": ParagraphStyle(
            "TitleCustom",
            parent=base["Title"],
            fontName="Helvetica-Bold",
            fontSize=22,
            leading=27,
            textColor=colors.HexColor("#0b3b2e"),
            alignment=TA_CENTER,
            spaceAfter=12,
        ),
        "h2": ParagraphStyle(
            "Heading2Custom",
            parent=base["Heading2"],
            fontName="Helvetica-Bold",
            fontSize=15,
            leading=19,
            textColor=colors.HexColor("#0b3b2e"),
            spaceBefore=10,
            spaceAfter=6,
        ),
        "h3": ParagraphStyle(
            "Heading3Custom",
            parent=base["Heading3"],
            fontName="Helvetica-Bold",
            fontSize=12,
            leading=15,
            textColor=colors.HexColor("#8b4b19"),
            spaceBefore=8,
            spaceAfter=4,
        ),
        "body": ParagraphStyle(
            "BodyCustom",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=10.5,
            leading=14,
            textColor=colors.HexColor("#1f2937"),
            spaceAfter=6,
        ),
        "meta": ParagraphStyle(
            "MetaCustom",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=10,
            leading=13,
            textColor=colors.HexColor("#475569"),
            alignment=TA_CENTER,
            spaceAfter=3,
        ),
        "bullet": ParagraphStyle(
            "BulletCustom",
            parent=base["BodyText"],
            fontName="Helvetica",
            fontSize=10.5,
            leading=14,
            leftIndent=0,
            textColor=colors.HexColor("#1f2937"),
        ),
        "code": ParagraphStyle(
            "CodeCustom",
            parent=base["BodyText"],
            fontName="Courier",
            fontSize=9,
            leading=12,
            backColor=colors.HexColor("#f7f4ec"),
            borderPadding=6,
            textColor=colors.HexColor("#111827"),
            spaceAfter=6,
        ),
    }
    return styles


def inline_format(text: str) -> str:
    text = escape_html(text)
    text = text.replace("**", "\u0000")
    parts = text.split("\u0000")
    for i in range(1, len(parts), 2):
        parts[i] = f"<b>{parts[i]}</b>"
    text = "".join(parts)
    text = text.replace("`", "\u0001")
    parts = text.split("\u0001")
    for i in range(1, len(parts), 2):
        parts[i] = f"<font name='Courier'>{parts[i]}</font>"
    return "".join(parts)


def parse_table(lines: List[str], start: int):
    rows = []
    i = start
    while i < len(lines) and lines[i].strip().startswith("|"):
        line = lines[i].strip()
        if set(line.replace("|", "").replace("-", "").replace(":", "").strip()) == set():
            i += 1
            continue
        cells = [c.strip() for c in line.strip("|").split("|")]
        rows.append(cells)
        i += 1
    return rows, i


def make_table(rows, styles):
    formatted = []
    for row in rows:
      formatted.append([Paragraph(inline_format(cell), styles["body"]) for cell in row])
    col_count = max(len(r) for r in rows)
    widths = [170 * mm / col_count] * col_count
    table = Table(formatted, colWidths=widths, hAlign="LEFT")
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0b3b2e")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, 0), 10),
                ("BOTTOMPADDING", (0, 0), (-1, 0), 8),
                ("TOPPADDING", (0, 0), (-1, 0), 8),
                ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#fcfbf7")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d6d3cb")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("LEFTPADDING", (0, 0), (-1, -1), 6),
                ("RIGHTPADDING", (0, 0), (-1, -1), 6),
                ("TOPPADDING", (0, 1), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 1), (-1, -1), 5),
            ]
        )
    )
    return table


def build_story():
    styles = build_styles()
    story = []
    lines = INPUT.read_text(encoding="utf-8").splitlines()
    i = 0
    while i < len(lines):
        raw = lines[i]
        line = raw.strip()
        if not line:
            i += 1
            continue

        if line.startswith("# "):
            story.append(Paragraph(inline_format(line[2:].strip()), styles["title"]))
            story.append(Spacer(1, 4))
            i += 1
            continue

        if line.startswith("**Submission:**") or line.startswith("**Category:**") or line.startswith("**System:**") or line.startswith("**Date:**"):
            story.append(Paragraph(inline_format(line), styles["meta"]))
            i += 1
            continue

        if line.startswith("## "):
            story.append(Spacer(1, 6))
            story.append(Paragraph(inline_format(line[3:].strip()), styles["h2"]))
            i += 1
            continue

        if line.startswith("### "):
            story.append(Paragraph(inline_format(line[4:].strip()), styles["h3"]))
            i += 1
            continue

        if line.startswith("|"):
            rows, i = parse_table(lines, i)
            story.append(make_table(rows, styles))
            story.append(Spacer(1, 8))
            continue

        if line.startswith("- "):
            items = []
            while i < len(lines) and lines[i].strip().startswith("- "):
                items.append(
                    ListItem(
                        Paragraph(inline_format(lines[i].strip()[2:]), styles["bullet"])
                    )
                )
                i += 1
            story.append(
                ListFlowable(
                    items,
                    bulletType="bullet",
                    start="circle",
                    leftPadding=16,
                    bulletFontName="Helvetica",
                    bulletFontSize=8,
                )
            )
            story.append(Spacer(1, 6))
            continue

        if line[:2].isdigit() and line[1:3] == ". ":
            items = []
            while i < len(lines):
                s = lines[i].strip()
                if len(s) > 3 and s[0].isdigit() and s[1:3] == ". ":
                    items.append(
                        ListItem(Paragraph(inline_format(s[3:]), styles["bullet"]))
                    )
                    i += 1
                else:
                    break
            story.append(
                ListFlowable(
                    items,
                    bulletType="1",
                    leftPadding=16,
                )
            )
            story.append(Spacer(1, 6))
            continue

        para_lines = [line]
        i += 1
        while i < len(lines):
            nxt = lines[i].strip()
            if not nxt:
                i += 1
                break
            if nxt.startswith(("# ", "## ", "### ", "- ", "|")):
                break
            if len(nxt) > 3 and nxt[0].isdigit() and nxt[1:3] == ". ":
                break
            para_lines.append(nxt)
            i += 1
        story.append(Paragraph(inline_format(" ".join(para_lines)), styles["body"]))

    return story


def add_page(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(colors.HexColor("#faf7f1"))
    canvas.rect(0, 0, width, height, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#0b3b2e"))
    canvas.rect(0, height - 10 * mm, width, 10 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#8b4b19"))
    canvas.rect(0, 0, width, 6 * mm, fill=1, stroke=0)
    canvas.setFillColor(colors.HexColor("#475569"))
    canvas.setFont("Helvetica", 9)
    canvas.drawRightString(width - 16 * mm, 10 * mm, f"Page {doc.page}")
    canvas.restoreState()


def main():
    doc = SimpleDocTemplate(
        str(OUTPUT),
        pagesize=A4,
        leftMargin=18 * mm,
        rightMargin=18 * mm,
        topMargin=18 * mm,
        bottomMargin=16 * mm,
        title="AidCare CodeSwitch Benchmark Report",
        author="Codex",
    )
    doc.build(build_story(), onFirstPage=add_page, onLaterPages=add_page)
    print(OUTPUT)


if __name__ == "__main__":
    main()
