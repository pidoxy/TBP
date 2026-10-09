"""Cheap, deterministic dominant-language detection for mixed speech (docs/07 §5.4).
Heuristic marker words after diacritic stripping; ties and weak evidence fall back to English (never to a guess
that would change the reply language wildly). Replace/augment with the eval-tuned detector later."""
from __future__ import annotations


from ..safety.normalize import tokenize

MARKERS: dict[str, set[str]] = {
    "pcm": {"dey", "don", "wetin", "abeg", "sef", "sabi", "pikin", "wahala", "comot", "dem", "wey", "oga", "na", "fit", "plenty", "sotey", "belle", "dis", "dat"},
    "ha": {"ina", "yana", "tana", "ciwo", "zazzabi", "jiki", "kuma", "amma", "yaro", "jin", "kamar", "zuciya", "numfashi", "asibiti", "ban", "kai", "ba", "hau", "tun", "yaushe", "alamomi"},
    "yo": {"mo", "ni", "ti", "kan", "ara", "ori", "ikun", "aisan", "omo", "wa", "fun", "won", "dun", "iba", "oyun", "mi", "le", "jade", "ko", "n"},
    "ig": {"m", "ya", "ka", "nke", "ihe", "obi", "isi", "afo", "ahu", "aru", "oria", "nwa", "enweghi", "ike", "ume", "ndi", "di", "ọ", "o", "gbu", "awa"},
    "en": {"the", "is", "has", "have", "and", "with", "for", "since", "my", "pain", "child", "he", "she", "i", "not", "of", "to", "in", "a", "fever", "cough", "chest", "since", "days", "baby", "can", "cannot", "breathe", "bleeding"},
}
# Words shared with English/Pidgin that should not by themselves count as the other language.
_AMBIGUOUS = {"na", "ni", "n", "m", "o", "mo", "ba", "ti", "le", "ya", "wa", "mi", "ko", "di", "ka", "ban", "kai", "hau", "tun", "won", "ara"}


def detect(text: str) -> tuple[str, list[str], float]:
    """Returns (dominant, detected_languages, confidence 0..1)."""
    toks = tokenize(text)
    if not toks:
        return "en", [], 0.0
    scores = {l: 0.0 for l in MARKERS}
    for t in toks:
        for l, words in MARKERS.items():
            if t in words:
                # English words are weak evidence in code-switched speech ("chest pain" appears in Hausa/Pidgin sentences);
                # native-language markers are strong evidence; short ambiguous tokens count little.
                scores[l] += 0.5 if l == "en" else (0.4 if t in _AMBIGUOUS else 1.5)
    ranked = sorted(scores.items(), key=lambda kv: (-kv[1], kv[0] != "en"))
    top, second = ranked[0], ranked[1]
    detected = [l for l, s in ranked if s >= 1.0]
    if top[1] < 1.0:
        return "en", detected, 0.0
    conf = min(1.0, (top[1] - second[1] + 0.5) / max(1.0, top[1] + 0.5))
    return top[0], detected, round(conf, 2)


