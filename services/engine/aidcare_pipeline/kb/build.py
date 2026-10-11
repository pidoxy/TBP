"""Build the knowledge base from the source register. Deterministic: same inputs ⇒ same kbVersion.

  python -m aidcare_pipeline.kb.build --repo-root ../.. --out services/engine/.kb      # local (uses raw extracts if present)
Sources are taken from data/knowledge/sources.json (status in-repo|local-only, role retrieval:*)."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from . import CHUNKER_VERSION
from .chunks import Chunk, chunk_id, write_chunks
from .idsr import load_idsr_dir
from .nso_json import load_summary_json
from .nso_layout import load_nso_layout
from . import neml as neml_mod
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
    ("KB-WHO-PEN-2020", "WHO PEN package for primary health care (2020)", "who-pen", "data/knowledge/raw/who-pen-2020.txt", "Guideline", 0.85, 4),
    ("KB-NG-HTN-2023", "Nigeria Hypertension Guidelines 2023-2028 (FMOH)", "ng-htn", "data/knowledge/raw/ng-htn-2023.txt", "Guideline", 0.85, 6),
    ("KB-NG-TB-7TH", "Nigeria National TB, Leprosy and Buruli Ulcer Management and Control Guidelines, 7th ed.", "ng-tb", "data/knowledge/raw/ng-tb-guidelines-7th.txt", "Guideline", 0.85, 10, 293),   # p.294+ = recording forms and an MOU
    ("KB-NG-TB-CHILD-2023", "Nigeria Desk Guide for TB in Children and Adolescents (2023)", "ng-tb", "data/knowledge/raw/ng-tb-children-desk-guide-2023.txt", "Guideline", 0.85, 2),
    ("KB-NG-HIV-2020", "Nigeria National Guidelines for HIV Prevention, Treatment and Care (2020)", "ng-hiv", "data/knowledge/raw/ng-hiv-guidelines-2020.txt", "Guideline", 0.85, 12),
    ("KB-NG-HEP-2023", "Nigeria National Guidelines for Viral Hepatitis (2023)", "ng-hep", "data/knowledge/raw/ng-hepatitis-guideline-2023.txt", "Guideline", 0.85, 8),
    ("KB-WHO-MALARIA-2026", "WHO Guidelines for malaria (10 September 2026)", "who-malaria", "data/knowledge/raw/who-malaria-guidelines-2026.txt", "Guideline", 0.85, 4),
]
NEML_SOURCES = [
    ("KB-NG-NEML-ADULT-2024", "Nigeria Essential Medicines List for Adults, 8th ed. (2024)", "adult-8th-2024", "data/knowledge/raw/ng-neml-adult-2024.txt"),
    ("KB-NG-NEML-CHILDREN-2020", "Nigeria Essential Medicines List for Children, 1st ed. (2020)", "children-1st-2020", "data/knowledge/raw/ng-neml-children-2020.txt"),
]
# OCR'd scans (clinical only). Pages below the confidence floor are dropped; chunks are marked `ocr` so the dose guard never
# accepts a number from them (a misread digit must not be able to validate a dose).
OCR_SOURCES = [
    ("KB-NG-STG-2016", "Nigeria Standard Treatment Guidelines, 2nd ed. (2016)", "ng-stg", "data/knowledge/raw/nigeria-stg-2016.txt", "Guideline", 0.75, 12, 80.0),
    ("KB-NG-HEP-RA-2024", "Nigeria Viral Hepatitis Guidelines — Rapid Advice update (2024)", "ng-hep", "data/knowledge/raw/ng-hepatitis-rapid-advice-2024.txt", "Guideline", 0.8, 1, 80.0),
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
        lay = p.with_suffix(".layout.txt")       # table-aware extraction (one chunk per standing-order row) when available
        if include_raw and lay.exists():
            c = load_nso_layout(lay, sid, name, fam); chunks += c; srcs.append({"id": sid, "kind": "fulltext-rows", "chunks": len(c), "sha256": _sha(lay)})
        elif include_raw and p.exists():
            c = load_nso_text(p, sid, name, fam); chunks += c; srcs.append({"id": sid, "kind": "fulltext", "chunks": len(c), "sha256": _sha(p)})
    for sid, name, fam, rel, stype, w, skip, *last in PDF_SOURCES:
        p = repo_root / rel
        if include_raw and p.exists():
            c = load_pdf_pages(p, sid, name, fam, stype, w, skip, last_page=last[0] if last else None); chunks += c; srcs.append({"id": sid, "kind": "fulltext", "chunks": len(c), "sha256": _sha(p)})
    for sid, name, fam, rel, stype, w, skip, min_conf in OCR_SOURCES:
        p = repo_root / rel; conf_p = Path(str(p) + ".conf.json")
        if include_raw and p.exists() and conf_p.exists():
            conf = json.loads(conf_p.read_text(encoding="utf-8"))
            pages = p.read_text(encoding="utf-8", errors="ignore").split("\f")
            kept = "\f".join(pg if conf.get(str(i), 0) >= min_conf else "" for i, pg in enumerate(pages, start=1))
            tmp = out / f".{sid}.filtered.txt"; tmp.write_text(kept, encoding="utf-8")
            c = load_pdf_pages(tmp, sid, name, fam, stype, w, skip); tmp.unlink()
            for ch in c: ch.fields = {**ch.fields, "ocr": True}
            chunks += c; srcs.append({"id": sid, "kind": "ocr", "chunks": len(c), "sha256": _sha(p), "minConfidence": min_conf})
    # Nigeria Essential Medicines List: a structured catalogue (neml.json) for deterministic availability notes, plus one chunk per
    # medicine for clinical retrieval. Its text layer has recognition errors, so the chunks are marked `ocr` (never validate a dose).
    catalogue = {}
    for sid, name, edition, rel in NEML_SOURCES:
        p = repo_root / rel
        if include_raw and p.exists():
            meds = neml_mod.parse(p.read_text(encoding="utf-8", errors="ignore").split("\f"), edition)
            catalogue[edition] = {"source": name, "medicines": [{"name": m.name, "key": m.key(), "forms": m.forms[:6], "lists": sorted(m.lists),
                                                                 "sections": sorted(x for x in m.sections if x), "complementary": m.complementary,
                                                                 "pages": sorted(m.pages)} for m in meds.values()]}
            c = []
            for m in meds.values():
                lists = ", ".join(neml_mod.LIST_LABELS[l] for l in sorted(m.lists))
                text = f"[{name} — {m.name}]\nMedicine: {m.name}\nForms and strengths: {' | '.join(m.forms[:6])}\nListed on: {lists}" + \
                       (f"\nTherapeutic group: {', '.join(sorted(x for x in m.sections if x))}" if m.sections else "")
                c.append(Chunk(id=chunk_id(sid, m.key()), source_id=sid, source_name=name, source_type="Formulary", kind="list", family="neml",
                               code=None, title=m.name, page=min(m.pages) if m.pages else None, text=text, heading_terms=m.name, weight=0.7,
                               fields={"ocr": True, "lists": sorted(m.lists)}))
            chunks += c; srcs.append({"id": sid, "kind": "list", "chunks": len(c), "sha256": _sha(p)})
    if catalogue:
        (out / "neml.json").write_text(json.dumps(catalogue, ensure_ascii=False) + "\n", encoding="utf-8")
    if not chunks:
        raise SystemExit("no knowledge sources found")
    chunks.sort(key=lambda c: (c.source_id, c.code or "", c.id))
    # The version covers what is actually indexed (every chunk id and text), not only the source files: a change in how a source
    # is processed (pages dropped, rows re-parsed) must yield a new kbVersion.
    content = hashlib.sha256("\n".join(f"{c.id}\t{c.text}" for c in chunks).encode()).hexdigest()
    h = hashlib.sha256(json.dumps([(s["id"], s["sha256"]) for s in srcs] + [CHUNKER_VERSION, SYNONYM_VERSION, content]).encode()).hexdigest()[:8]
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
