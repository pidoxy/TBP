#!/usr/bin/env python3
"""Retrieval evaluation (FR-KB-04, TC-KB-04). Reports hit@1/3/5, MRR, age-section accuracy and the relevance threshold that
separates on-topic from off-topic queries. The gold set is engineer-authored; a clinician-reviewed set replaces it for the release gate."""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services" / "engine"))
from aidcare_pipeline.kb.chunks import read_chunks          # noqa: E402
from aidcare_pipeline.kb.retriever import LexicalRetriever  # noqa: E402


def load_gold(p: Path) -> list[dict]:
    return [json.loads(l) for l in p.read_text(encoding="utf-8").splitlines() if l.strip()]


def evaluate(retr: LexicalRetriever, gold: list[dict], k: int = 5) -> dict:
    pos = [g for g in gold if not g.get("negative")]; neg = [g for g in gold if g.get("negative")]
    h1 = h3 = h5 = 0; rr = 0.0; sec_ok = sec_n = 0; misses = []
    for g in pos:
        hits = retr.retrieve([g["q"]], top_k=k, age_years=g.get("age"), sex=g.get("sex"))
        rank = next((i + 1 for i, h in enumerate(hits) if any(e.lower() in h.chunk.title.lower() for e in g["expect"])), None)
        if rank:
            rr += 1 / rank; h1 += rank <= 1; h3 += rank <= 3; h5 += rank <= 5
        else: misses.append((g["q"], [h.chunk.citation for h in hits[:3]]))
        if g.get("sec") and hits:
            sec_n += 1; sec_ok += (hits[0].chunk.code or "").split(".")[0] == g["sec"]
    pos_rel = [retr.retrieve([g["q"]], 1, g.get("age"), g.get("sex"))[0].relevance for g in pos]
    neg_rel = [(retr.retrieve([g["q"]], 1)[0].relevance if retr.retrieve([g["q"]], 1) else 0.0) for g in neg]
    return {"n": len(pos), "hit@1": h1 / len(pos), "hit@3": h3 / len(pos), "hit@5": h5 / len(pos), "mrr": rr / len(pos),
            "age_section_acc": (sec_ok / sec_n) if sec_n else None, "pos_rel": pos_rel, "neg_rel": neg_rel, "misses": misses}


def best_threshold(pos_rel: list[float], neg_rel: list[float]) -> tuple[float, float, float]:
    """Smallest threshold that rejects every negative; returns (threshold, positives kept %, negatives rejected %)."""
    cands = sorted(set(round(x, 2) for x in pos_rel + neg_rel))
    best = (0.0, 0.0, 0.0)
    for t in cands:
        kept = sum(r >= t for r in pos_rel) / len(pos_rel); rej = sum(r < t for r in neg_rel) / len(neg_rel)
        if rej >= 1.0 and kept >= best[1]: best = (t, kept, rej)
    return best if best[2] else (max(neg_rel) + 0.01 if neg_rel else 0.0, sum(r > max(neg_rel) for r in pos_rel) / len(pos_rel), 1.0)


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("--kb", default=str(ROOT / "services/engine/.kb/kb_chunks.jsonl")); ap.add_argument("--gold", default=str(ROOT / "eval/retrieval/gold.jsonl"))
    ap.add_argument("--misses", action="store_true"); a = ap.parse_args()
    retr = LexicalRetriever(read_chunks(Path(a.kb)), "eval")
    r = evaluate(retr, load_gold(Path(a.gold)))
    t, kept, rej = best_threshold(r["pos_rel"], r["neg_rel"])
    print(f"n={r['n']}  hit@1={r['hit@1']:.2f}  hit@3={r['hit@3']:.2f}  hit@5={r['hit@5']:.2f}  MRR={r['mrr']:.2f}  age-section={r['age_section_acc']:.2f}")
    print(f"relevance threshold that rejects all {len(r['neg_rel'])} off-topic queries: {t:.2f} (keeps {kept:.0%} of on-topic)")
    print(f"off-topic max relevance={max(r['neg_rel']):.2f}  on-topic median={sorted(r['pos_rel'])[len(r['pos_rel'])//2]:.2f}")
    if a.misses:
        for q, top in r["misses"]: print(" MISS:", q, "->", top)
    return 0


if __name__ == "__main__":
    sys.exit(main())
