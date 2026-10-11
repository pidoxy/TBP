"""Lexical (BM25) retriever over knowledge-base chunks, with heading boost, lay-term expansion, per-section diversity,
age/sex awareness for the national-standing-orders numbering scheme, and a *relevance* score (idf-weighted query coverage)
so the engine can say "no matching standing order" instead of citing a weak hit."""
from __future__ import annotations

import math
from collections import Counter, defaultdict
from dataclasses import dataclass

from .chunks import Chunk
from .synonyms import expand
from .text import tokens

K1, B = 1.4, 0.75
HEADING_BOOST = 4        # heading/case terms count 4x in term frequency
RRF_K = 60
HEAD_IDF_MIN = 1.2
GENERIC_HEAD = frozenset(tokens("child children adult adults health care disorder disorders condition conditions visit first early middle management general section elderly newborn baby patient"))
# Audience prior: the CHW product follows the CHEW orders first, then CHO, then JCHEW.
REFERENCE_FAMILIES = frozenset({"who-imci", "idsr-tg", "ng-stg", "who-pen", "ng-htn", "neml", "ng-tb", "ng-hiv", "ng-hep", "who-malaria"})   # clinical-only references: no heading shortcut (OCR / generic headings)
FAMILY_WEIGHT = {"chew": 1.0, "cho": 0.95, "jchew": 0.9}

# NSO section families → age window in days (None = no age semantics). Section number = first code segment.
_AGE_DAYS = {"1": (0, 28), "2": (29, 365 * 5), "3": (365 * 5, 365 * 10), "4": (365 * 10, 365 * 19), "5": (365 * 19, 365 * 200), "6": (365 * 12, 365 * 55), "7": (365 * 60, 365 * 200)}
_FAMILIES_WITH_SCHEME = {"chew", "cho", "jchew"}


@dataclass
class Hit:
    chunk: Chunk
    score: float
    relevance: float


class LexicalRetriever:
    kind = "lexical"

    def __init__(self, chunks: list[Chunk], version: str = "unversioned"):
        self.version = version
        self.chunks = chunks
        self._tf: list[Counter] = []
        self._len: list[int] = []
        df: Counter = Counter()
        for c in chunks:
            tf = Counter(tokens(c.text))
            for t, n in Counter(tokens(c.heading_terms)).items():
                tf[t] += n * HEADING_BOOST
            self._tf.append(tf); self._len.append(sum(tf.values()))
            df.update(tf.keys())
        n = max(1, len(chunks))
        self._unknown_idf = math.log(1 + n)    # a query word the corpus has never seen is strong evidence the topic is not covered
        self._heads: list[set[str]] = [set(tokens(c.heading_terms)) for c in chunks]
        self._avgdl = (sum(self._len) / n) or 1.0
        self._idf = {t: math.log(1 + (n - d + 0.5) / (d + 0.5)) for t, d in df.items()}
        self._post: dict[str, list[int]] = defaultdict(list)
        for i, tf in enumerate(self._tf):
            for t in tf: self._post[t].append(i)

    # ── scoring ──────────────────────────────────────────────────────────────
    def _bm25(self, q_terms: list[str]) -> dict[int, float]:
        scores: dict[int, float] = defaultdict(float)
        for t in set(q_terms):
            idf = self._idf.get(t)
            if idf is None: continue
            for i in self._post[t]:
                tf = self._tf[i][t]
                scores[i] += idf * tf * (K1 + 1) / (tf + K1 * (1 - B + B * self._len[i] / self._avgdl))
        return scores

    def _relevance(self, i: int, groups: list[set[str]]) -> float:
        """Relevance 0..1 = max( idf-weighted coverage of the query's terms in the chunk,
        0.85 when a *discriminative* query word names the chunk's heading — "vomits" ↔ VOMITING).
        Generic heading words ("child", "adult", "care") never count, so off-topic queries stay low.
        Guards against a single stray word carrying an off-topic question: when most of the question is unknown to the corpus,
        or only one word matches at all, the heading bonus is withheld and coverage is capped."""
        cov = self._coverage(i, groups)
        if self.chunks[i].family in REFERENCE_FAMILIES:   # large generic reference text: coverage only, discounted — no heading shortcut
            return cov * 0.8
        if self._unknown_share(groups) > 0.4 and sum(any(t in self._idf for t in g) for g in groups) <= 1:
            return cov
        for g in groups:
            for t in g:
                if t in self._heads[i] and t not in GENERIC_HEAD and self._idf.get(t, 0.0) >= HEAD_IDF_MIN:
                    return max(cov, 0.85)
        return cov

    def _unknown_share(self, groups: list[set[str]]) -> float:
        tot = unk = 0.0
        for g in groups:
            if all(t not in self._idf for t in g): unk += self._unknown_idf; tot += self._unknown_idf
            else: tot += max((self._idf.get(t, 0.0) for t in g), default=0.0)
        return unk / tot if tot else 0.0

    def _coverage(self, i: int, groups: list[set[str]]) -> float:
        tot = got = 0.0
        for g in groups:
            w = max((self._idf.get(t, self._unknown_idf) for t in g), default=0.0)
            if w <= 0: continue
            tot += w
            if any(t in self._tf[i] for t in g): got += w
        return got / tot if tot else 0.0

    @staticmethod
    def _scheme_factor(c: Chunk, age_years: float | None, sex: str | None) -> float:
        if c.family not in _FAMILIES_WITH_SCHEME or not c.code:
            return 1.0
        sec = c.code.split(".")[0]; f = 1.0
        if sec == "8": return 0.5 if (age_years is not None or sex) else 0.8   # facility management: rarely the answer to a clinical query
        if age_years is not None and sec in _AGE_DAYS:
            lo, hi = _AGE_DAYS[sec]; d = age_years * 365.25
            f *= 1.3 if lo <= d <= hi else 0.65
        if sex == "MALE" and sec == "6": f *= 0.4          # maternal health
        return f

    def _head_bonus(self, i: int, q_terms: set[str]) -> float:
        """A query that names the condition ("vomits", "headache") should favour the section titled with it (cap ×2.2)."""
        m = len(self._heads[i] & q_terms)
        return min(2.2, 1.0 + 0.6 * m) if m else 1.0

    def retrieve(self, queries: list[str], top_k: int = 3, age_years: float | None = None, sex: str | None = None, per_section: int = 1) -> list[Hit]:
        queries = [q for q in queries if q and q.strip()]
        if not queries: return []
        joined = " ".join(queries)
        runs = [joined] + (queries if len(queries) > 1 else [])
        fused: dict[int, float] = defaultdict(float)
        for r in runs:
            qt = tokens(expand(r))
            for rank, (i, _s) in enumerate(sorted(self._bm25(qt).items(), key=lambda kv: -kv[1])[:60]):
                fused[i] += 1.0 / (RRF_K + rank)
        # relevance groups: each ORIGINAL query word + the canonical terms its lay phrase expands to
        groups: list[set[str]] = []
        base = tokens(joined)
        expanded_extra = set(tokens(expand(joined))) - set(base)
        for t in dict.fromkeys(base):
            groups.append({t})
        if expanded_extra and groups:
            groups.append(expanded_extra)   # one group: any canonical synonym counts
        qset = set(base)
        def final(i: int, s: float) -> float:
            c = self.chunks[i]
            return s * c.weight * FAMILY_WEIGHT.get(c.family, 1.0) * self._scheme_factor(c, age_years, sex) * self._head_bonus(i, qset)
        ranked = sorted(((i, final(i, s)) for i, s in fused.items()), key=lambda kv: -kv[1])
        out: list[Hit] = []; seen: Counter = Counter()
        for i, s in ranked:
            c = self.chunks[i]
            # One hit per section across the three NSO editions (CHEW/CHO/JCHEW repeat each other), so top-k are distinct topics.
            key = ((c.code or c.id), (c.title or "").upper()[:24]) if c.family in _FAMILIES_WITH_SCHEME else (c.family, c.code or c.id)
            if per_section and seen[key] >= per_section: continue
            seen[key] += 1
            out.append(Hit(c, s, self._relevance(i, groups)))
            if len(out) >= top_k: break
        return out
