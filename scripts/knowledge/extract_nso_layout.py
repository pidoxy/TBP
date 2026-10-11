#!/usr/bin/env python3
"""Layout-preserving text of the National Standing Orders PDFs (input to the table-aware KB loader).

  python scripts/knowledge/extract_nso_layout.py      # reads data/knowledge/raw/dl/nso-{chew,cho,jchew}-2024.pdf
Writes data/knowledge/raw/{chew,cho,jchew}.layout.txt (git-ignored; same unverified permission as the other NSO extracts).
Originals: committed to public history in Engine 7e1053b (CHEW sections 1-7, CHO sections 1-8, JCHEW text-only 1-7)."""
import subprocess
from pathlib import Path

RAW = Path(__file__).resolve().parents[2] / "data/knowledge/raw"
for fam in ("chew", "cho", "jchew"):
    pdf = RAW / "dl" / f"nso-{fam}-2024.pdf"
    out = RAW / f"{fam}.layout.txt"
    subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), str(out)], check=True)
    print(out.name, out.stat().st_size, "bytes")
