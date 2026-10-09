"""Text normalisation shared by indexing and querying. Deterministic, dependency-free."""
from __future__ import annotations

import re

STOPWORDS = frozenset("""a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during
each few for from further had has have having he her here hers herself him himself his how i if in into is it its itself just me more most my myself no nor not of off on once only
or other our ours ourselves out over own same she should so some such than that the their theirs them themselves then there these they this those through to too under until up very was we
were what when where which while who whom why will with you your yours yourself yourselves ask check give use using used may might must shall also per etc""".split())

_SPELL = (("oe", "e"), ("ae", "e"), ("ph", "f"))   # diarrhoea/diarrhea, oedema/edema, anaemia/anemia, haemorrhage/hemorrhage
_TOKEN = re.compile(r"[a-z0-9]+")


def stem(w: str) -> str:
    """Light, consistent stemmer (not Porter): plural/gerund/past endings after UK→US spelling folding."""
    for a, b in _SPELL:
        w = w.replace(a, b)
    if len(w) <= 3 or w.isdigit():
        return w
    if w.endswith("ies") and len(w) > 4: return w[:-3] + "y"
    if w.endswith("sses"): return w[:-2]
    if w.endswith("ing") and len(w) > 5: return w[:-3]
    if w.endswith("ed") and len(w) > 4: return w[:-2]
    if w.endswith("es") and len(w) > 4 and w[-3] in "sxz": return w[:-2]
    if w.endswith("s") and not w.endswith(("ss", "us", "is")) and len(w) > 3: return w[:-1]
    return w


def tokens(text: str, keep_stop: bool = False) -> list[str]:
    out = []
    for m in _TOKEN.finditer(text.lower().replace("’", "'")):
        w = m.group(0)
        if not keep_stop and w in STOPWORDS:
            continue
        out.append(stem(w))
    return out


_PAGE = re.compile(r"^\s*PAGE\s+(\d{1,4})\s*$", re.I)
_RUNNING = re.compile(r"^\s*NATIONAL STANDING ORDERS( FOR .*)?\s*$", re.I)


def clean_lines(raw: str) -> list[tuple[str, int | None]]:
    """Returns (line, page) pairs with running headers/page markers removed and soft hyphenation joined."""
    raw = raw.replace("\x0c", "\n").replace("­", "")
    page: int | None = None
    out: list[tuple[str, int | None]] = []
    for ln in raw.splitlines():
        m = _PAGE.match(ln)
        if m:
            page = int(m.group(1)); continue
        s = ln.strip()
        if not s or _RUNNING.match(s):
            continue
        out.append((s, page))
    return out
