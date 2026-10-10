from pathlib import Path
import re

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    KeepTogether,
    LongTable,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    TableStyle,
)

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "PRD.md"
OUTPUT = ROOT / "output" / "pdf" / "aidcare-product-requirements-document.pdf"

NAVY = colors.HexColor("#14324A")
TEAL = colors.HexColor("#008A8A")
INK = colors.HexColor("#1F2937")
MUTED = colors.HexColor("#52616B")
PALE_TEAL = colors.HexColor("#E8F5F4")
PALE_GREY = colors.HexColor("#F3F6F8")


def xml(text: str) -> str:
    return (text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
                .replace("*", ""))


styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="TitlePage", parent=styles["Title"], fontName="Helvetica-Bold",
                          fontSize=29, leading=34, textColor=NAVY, alignment=TA_CENTER, spaceAfter=12))
styles.add(ParagraphStyle(name="Subtitle", parent=styles["Normal"], fontName="Helvetica",
                          fontSize=12, leading=18, textColor=MUTED, alignment=TA_CENTER))
styles.add(ParagraphStyle(name="H1Custom", parent=styles["Heading1"], fontName="Helvetica-Bold",
                          fontSize=18, leading=23, textColor=NAVY, spaceBefore=16, spaceAfter=9,
                          keepWithNext=True))
styles.add(ParagraphStyle(name="H2Custom", parent=styles["Heading2"], fontName="Helvetica-Bold",
                          fontSize=13, leading=17, textColor=TEAL, spaceBefore=12, spaceAfter=6,
                          keepWithNext=True))
styles.add(ParagraphStyle(name="BodyCustom", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=9.4, leading=14.2, textColor=INK, spaceAfter=7))
styles.add(ParagraphStyle(name="BulletCustom", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=9.4, leading=13.6, leftIndent=14, firstLineIndent=-9,
                          textColor=INK, spaceAfter=3))
styles.add(ParagraphStyle(name="NumberCustom", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=9.4, leading=13.6, leftIndent=17, firstLineIndent=-12,
                          textColor=INK, spaceAfter=3))
styles.add(ParagraphStyle(name="TableCell", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=7.6, leading=10.0, textColor=INK))
styles.add(ParagraphStyle(name="TableHeader", parent=styles["BodyText"], fontName="Helvetica-Bold",
                          fontSize=7.7, leading=10.0, textColor=colors.white))


def footer(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setStrokeColor(colors.HexColor("#D5E1E6"))
    canvas.line(18 * mm, 15 * mm, width - 18 * mm, 15 * mm)
    canvas.setFillColor(MUTED)
    canvas.setFont("Helvetica", 7.5)
    canvas.drawString(18 * mm, 9.5 * mm, "AidCare | Product Requirements Document | Draft for product and clinical review")
    canvas.drawRightString(width - 18 * mm, 9.5 * mm, f"Page {doc.page}")
    canvas.restoreState()


def title_page(canvas, doc):
    canvas.saveState()
    width, height = A4
    canvas.setFillColor(NAVY)
    canvas.rect(0, height - 20 * mm, width, 20 * mm, fill=1, stroke=0)
    canvas.setFillColor(TEAL)
    canvas.rect(0, height - 24 * mm, width, 4 * mm, fill=1, stroke=0)
    canvas.restoreState()


def parse_table(lines, index):
    rows = []
    while index < len(lines) and lines[index].startswith("|"):
        raw = [x.strip() for x in lines[index].strip().strip("|").split("|")]
        if not all(set(cell) <= {"-", ":"} for cell in raw):
            rows.append(raw)
        index += 1
    return rows, index


def table_flow(rows):
    ncols = len(rows[0])
    width = 174 * mm
    col_widths = [width / ncols] * ncols
    if ncols == 3:
        col_widths = [31 * mm, 59 * mm, 84 * mm]
    elif ncols == 2:
        col_widths = [55 * mm, 119 * mm]
    data = []
    for row_i, row in enumerate(rows):
        style = styles["TableHeader"] if row_i == 0 else styles["TableCell"]
        data.append([Paragraph(xml(cell), style) for cell in row])
    table = LongTable(data, colWidths=col_widths, repeatRows=1, hAlign="LEFT")
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), NAVY),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BACKGROUND", (0, 1), (-1, -1), colors.white),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, PALE_GREY]),
        ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#D6E0E5")),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 5),
        ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    return [table, Spacer(1, 8)]


def build_story(markdown: str):
    lines = markdown.splitlines()
    story = [Spacer(1, 78 * mm)]
    story.append(Paragraph("AidCare", styles["TitlePage"]))
    story.append(Paragraph("Product Requirements Document", styles["TitlePage"]))
    story.append(Spacer(1, 8 * mm))
    story.append(Paragraph("AI-assisted frontline care for Nigerian healthcare settings", styles["Subtitle"]))
    story.append(Spacer(1, 20 * mm))
    story.append(Paragraph("Version 1.0 | 8 September 2026", styles["Subtitle"]))
    story.append(Paragraph("Draft for product and clinical review", styles["Subtitle"]))
    story.append(PageBreak())

    i = 0
    while i < len(lines):
        line = lines[i].strip()
        if not line or line.startswith("**Version:") or line.startswith("**Date:") or line.startswith("**Status:") or line.startswith("**Product:"):
            i += 1
            continue
        if line.startswith("# "):
            i += 1
            continue
        if line.startswith("## "):
            story.append(Paragraph(xml(line[3:]), styles["H1Custom"]))
        elif line.startswith("### "):
            story.append(Paragraph(xml(line[4:]), styles["H2Custom"]))
        elif line.startswith("|"):
            rows, i = parse_table(lines, i)
            story.extend(table_flow(rows))
            continue
        elif line.startswith("- "):
            story.append(Paragraph("• " + xml(line[2:]), styles["BulletCustom"]))
        elif re.match(r"^\d+\. ", line):
            number, body = line.split(". ", 1)
            story.append(Paragraph(f"{number}. " + xml(body), styles["NumberCustom"]))
        else:
            story.append(Paragraph(xml(line), styles["BodyCustom"]))
        i += 1
    return story


def main():
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    doc = BaseDocTemplate(str(OUTPUT), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                          topMargin=18 * mm, bottomMargin=22 * mm, title="AidCare Product Requirements Document",
                          author="AidCare")
    first_frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="cover")
    body_frame = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="body")
    doc.addPageTemplates([
        PageTemplate(id="Cover", frames=first_frame, onPage=title_page),
        PageTemplate(id="Body", frames=body_frame, onPage=footer),
    ])
    story = build_story(SOURCE.read_text())
    # Switch every page after the cover to the regular template.
    from reportlab.platypus import NextPageTemplate
    story.insert(7, NextPageTemplate("Body"))
    doc.build(story)
    print(OUTPUT)


if __name__ == "__main__":
    main()
