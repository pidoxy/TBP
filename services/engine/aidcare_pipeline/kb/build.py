"""Build the knowledge base from the source register. Deterministic: same inputs ⇒ same kbVersion.

  python -m aidcare_pipeline.kb.build --repo-root ../.. --out services/engine/.kb      # local (uses raw extracts if present)
Sources are taken from data/knowledge/sources.json (status in-repo|local-only, role retrieval:*)."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from . import CHUNKER_VERSION
from .chunks import Chunk, write_chunks
from .idsr import load_idsr_dir
from .nso_json import load_summary_json
from .nso_text import load_nso_text
from .pdf_pages import load_pdf_pages
from .synonyms import SYNONYM_VERSION

SUMMARY_SOURCES = [
    ("KB-NSO-CHEW", "CHEW National Standing Orders (2024, digitised summary)", "chew", "services/engine/data/source_documents/national_standing_orders_chew.json"),
    ("KB-NSO-CHO", "CHO National Standing Orders (2024, digitised summary)", "cho", "services/engine/data/source_documents/national_standing_orders_cho.json"),
]
FULLTEXT_SOURCES = [
    ("KB-NSO-CHEW-FULL", "CHEW National Standing Orders (2024)", "chew", "data/knowledge/raw/chew.txt"),
    ("KB-NSO-CHO-FULL", "CHO National Standing Orders (2024)", "cho", "data/knowledge/raw/cho.txt"),
    ("KB-NSO-JCHEW-FULL", "JCHEW National Standing Orders (2024)", "jchew", "data/knowledge/raw/jchew.txt"),
]
# (id, name, family, path, source_type, weight, skip_first_pages) — clinical mode only (not in the CHW retriever scope)
PDF_SOURCES = [
    ("KB-WHO-IMCI-2014", "WHO IMCI chart booklet (2014)", "who-imci", "data/knowledge/raw/who-imci-2014.txt", "Guideline", 0.85, 0),
    ("KB-NCDC-IDSR-2019", "NCDC IDSR Technical Guidelines, 3rd ed. (2019)", "idsr-tg", "data/knowledge/raw/ncdc-idsr-2019.txt", "IDSR", 0.8, 10),
]


def _sha(p: Path) -> str:
    return hashlib.sha256(p.read_bytes()).hexdigest()


def build(repo_root: Path, out: Path, include_raw: bool = True) -> dict:
    out.mkdir(parents=True, exist_ok=True)
    chunks: list[Chunk] = []; srcs = []
    for sid, name, fam, rel in SUMMARY_SOURCES:
        p = repo_root / rel
        if p.exists():
            c = load_summary_json(p, sid, name, fam); chunks += c; srcs.append({"id": sid, "kind": "summary", "chunks": len(c), "sha256": _sha(p)})
    idsr = repo_root / "services/engine/data/medical/idsr_all_diseases_combined"
    if idsr.exists():
        c = load_idsr_dir(idsr); chunks += c
        srcs.append({"id": "KB-IDSR-NG", "kind": "summary", "chunks": len(c), "sha256": hashlib.sha256(b"".join(f.read_bytes() for f in sorted(idsr.glob("*.json")))).hexdigest()})
    for sid, name, fam, rel in FULLTEXT_SOURCES:
        p = repo_root / rel
        if include_raw and p.exists():
            c = load_nso_text(p, sid, name, fam); chunks += c; srcs.append({"id": sid, "kind": "fulltext", "chunks": len(c), "sha256": _sha(p)})
    for sid, name, fam, rel, stype, w, skip in PDF_SOURCES:
        p = repo_root / rel
        if include_raw and p.exists():
            c = load_pdf_pages(p, sid, name, fam, stype, w, skip); chunks += c; srcs.append({"id": sid, "kind": "fulltext", "chunks": len(c), "sha256": _sha(p)})
    if not chunks:
        raise SystemExit("no knowledge sources found")
    chunks.sort(key=lambda c: (c.source_id, c.code or "", c.id))
    h = hashlib.sha256(json.dumps([(s["id"], s["sha256"]) for s in srcs] + [CHUNKER_VERSION, SYNONYM_VERSION]).encode()).hexdigest()[:8]
    version = f"kb-{h}"
    write_chunks(out / "kb_chunks.jsonl", chunks)
    manifest = {"kbVersion": version, "chunkerVersion": CHUNKER_VERSION, "synonymVersion": SYNONYM_VERSION, "retrieval": "bm25-lexical", "sources": srcs, "totalChunks": len(chunks)}
    (out / "kb_manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


def main() -> None:
    ap = argparse.ArgumentParser(); ap.add_argument("--repo-root", default="../.."); ap.add_argument("--out", required=True); ap.add_argument("--no-raw", action="store_true")
    a = ap.parse_args()
    m = build(Path(a.repo_root).resolve(), Path(a.out), include_raw=not a.no_raw)
    print(f"kbVersion={m['kbVersion']} chunks={m['totalChunks']} sources={[ (s['id'], s['chunks']) for s in m['sources']]}")


if __name__ == "__main__":
    main()
