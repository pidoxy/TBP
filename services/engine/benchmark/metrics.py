# benchmark/metrics.py
# WER / CER with and without normalization. Implemented directly (Levenshtein over
# token/char sequences) so the harness has ZERO extra dependencies — one less thing
# to install under deadline. Matches Intron's four-metric convention
# (WER/CER x normalized/unnormalized).

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import List


def _edit_distance(ref: List[str], hyp: List[str]) -> int:
    """Levenshtein distance between two token sequences (word- or char-level)."""
    n, m = len(ref), len(hyp)
    if n == 0:
        return m
    if m == 0:
        return n
    prev = list(range(m + 1))
    for i in range(1, n + 1):
        cur = [i] + [0] * m
        ri = ref[i - 1]
        for j in range(1, m + 1):
            cost = 0 if ri == hyp[j - 1] else 1
            cur[j] = min(prev[j] + 1,        # deletion
                         cur[j - 1] + 1,      # insertion
                         prev[j - 1] + cost)  # substitution
        prev = cur
    return prev[m]


def normalize(text: str) -> str:
    """Normalization for the 'normalized' metrics: NFKC, lowercase, strip
    punctuation, collapse whitespace. Language-agnostic on purpose — we compare
    every model under the identical transform."""
    text = unicodedata.normalize("NFKC", text).lower()
    text = re.sub(r"[^\w\s]", " ", text, flags=re.UNICODE)  # drop punctuation
    text = re.sub(r"\s+", " ", text).strip()
    return text


def wer(reference: str, hypothesis: str, do_normalize: bool = True) -> float:
    ref = normalize(reference) if do_normalize else reference
    hyp = normalize(hypothesis) if do_normalize else hypothesis
    ref_tokens, hyp_tokens = ref.split(), hyp.split()
    if not ref_tokens:
        return 0.0 if not hyp_tokens else 1.0
    return _edit_distance(ref_tokens, hyp_tokens) / len(ref_tokens)


def cer(reference: str, hypothesis: str, do_normalize: bool = True) -> float:
    ref = normalize(reference) if do_normalize else reference
    hyp = normalize(hypothesis) if do_normalize else hypothesis
    ref_chars, hyp_chars = list(ref.replace(" ", "")), list(hyp.replace(" ", ""))
    if not ref_chars:
        return 0.0 if not hyp_chars else 1.0
    return _edit_distance(ref_chars, hyp_chars) / len(ref_chars)


@dataclass
class SampleScore:
    wer_norm: float
    wer_raw: float
    cer_norm: float
    cer_raw: float

    @classmethod
    def compute(cls, reference: str, hypothesis: str) -> "SampleScore":
        return cls(
            wer_norm=wer(reference, hypothesis, True),
            wer_raw=wer(reference, hypothesis, False),
            cer_norm=cer(reference, hypothesis, True),
            cer_raw=cer(reference, hypothesis, False),
        )
