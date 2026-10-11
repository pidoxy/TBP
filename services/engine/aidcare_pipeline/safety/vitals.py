"""Deterministic blood-pressure rules, taken from the National Standing Orders for CHEWs (2024) table rows as extracted row by row
(kb/nso_layout.py). Numbers in free text are parsed by code, never by the model. Each rule names its row; nothing is engineer-invented.

Severity mapping used everywhere: standing-order "Severe condition" -> URGENT; "Moderate to severe" / "Severe to moderate" -> REFER;
"Moderate" or "Mild" -> no floor (the standing order treats locally and reviews).

  §6.1 p.312 row V    headache / visual disturbance / epigastric pain / vomiting / nausea; gestational age > 20 weeks; BP > 160/110
                      -> Severe condition, suspect severe pre-eclampsia (MgSO4, refer immediately)                      -> URGENT
  §6.1 p.312 row VIII headache, puffiness of the face or generalised oedema; gestational age > 20 weeks; BP > 140/90; protein 2+
                      -> Moderate to severe condition, suspect mild pre-eclampsia                                       -> REFER
  §6.3 p.322 row 1    severe headache or convulsion a few days after delivery; BP 140/90 or above
                      -> Severe condition, suspect postpartum eclampsia                                                 -> URGENT
  §5.8 p.256 row I    chest pain with nausea, difficult breathing, vomiting or radiating pain; BP > 180/110
                      -> Severe condition, refer immediately                                                            -> URGENT
  §5.23 p.285 row III headache and/or dizziness; BP > 160/100 -> Severe condition, suspect severe hypertension          -> URGENT
  (§5.9 row III, headache with BP >= 140/90, is "Moderate condition": treated and reviewed, so it sets no floor.)

"BP > a/b" is read as systolic > a OR diastolic > b. Gestational age: pregnancy rows apply when a stated age is over 20 weeks or when
no age is stated (failing toward caution); 20 weeks or less uses the non-pregnancy rows. Row VIII's urine protein is usually not
known at triage; the row is applied on the other criteria and the alert asks for a urine protein check.
Implausible readings (outside 50-300 / 20-200, or diastolic >= systolic) are ignored rather than guessed at."""
from __future__ import annotations

import re
from typing import List, Optional, Tuple

from .redflags import RedFlagHit

_BP = re.compile(r"(?<![\d/])(\d{2,3})\s*(?:/|over|on)\s*(\d{2,3})(?![\d/])", re.I)
_BP_CONTEXT = re.compile(r"\b(bp|b\.p\.|blood pressure|pressure|mmhg|hypertens\w*)\b", re.I)
_PREGNANT = re.compile(r"\b(pregnan\w*|gestation\w*|antenatal|anc\b|g\d\s*p\d|get belle|carry belle|dey carry belle|"
                       r"ina da ciki|tana da ciki|mai ciki|juna biyu|mo loyun|o loyun|aboyun|alaboyun|dị ime|di ime)", re.I)
_POSTPARTUM = re.compile(r"\b(deliver(?:ed|y)\s+(?:a few|\d+|few|two|three)\s+days?|postpartum|post-partum|after (?:she )?deliver\w*|just delivered|gave birth)", re.I)
_GA = re.compile(r"\b(\d{1,2})\s*(?:weeks?|wks?)\b", re.I)
_LOCAL_HEADACHE = r"head dey pain|ciwon kai|kaina na ciwo|ori n fo|ori fifo|orí ń fọ́|isi ọwụwa|isi na-awa|isi na awa"
_ROW_V = re.compile(r"\b(headache|head ache|visual|vision|blurr\w*|epigastric|vomit\w*|nausea|eye dey blur|" + _LOCAL_HEADACHE + ")", re.I)
_ROW_VIII = re.compile(r"\b(headache|head ache|" + _LOCAL_HEADACHE + r"|puff\w*|swollen face|swelling of the face|face (?:is |don )?swell\w*|oedema|edema|swelling (?:all over|of the body))", re.I)
_PP_ECLAMPSIA = re.compile(r"\b(severe headache|convuls\w*|fits?)\b", re.I)
_HEADACHE_DIZZY = re.compile(r"\b(headache|head ache|" + _LOCAL_HEADACHE + r"|dizz\w*|giddi\w*)", re.I)
_CHEST_PAIN = re.compile(r"\b(chest pain|chest dey pain|pain in (?:the|his|her|my) chest)", re.I)
_CHEST_WITH = re.compile(r"\b(nausea|vomit\w*|difficult(?:y)? (?:in )?breathing|short(?:ness)? of breath|radiat\w*|(?:to|into|down) (?:the |his |her |my )?(?:left |right )?(?:neck|jaw|arm|shoulder|back))", re.I)

SOURCES = {
    "RF-BP-SEVERE-PREECLAMPSIA": "CHEW National Standing Orders (2024) §6.1 PRENATAL (ANTENATAL) CARE (p.312), row V",
    "RF-BP-PREECLAMPSIA": "CHEW National Standing Orders (2024) §6.1 PRENATAL (ANTENATAL) CARE (p.312), row VIII",
    "RF-BP-POSTPARTUM-ECLAMPSIA": "CHEW National Standing Orders (2024) §6.3 POSTNATAL DISORDERS (p.322), row 1",
    "RF-BP-CHEST-PAIN": "CHEW National Standing Orders (2024) §5.8 CHEST PAIN (p.256), row I",
    "RF-BP-SEVERE-HYPERTENSION": "CHEW National Standing Orders (2024) §5.23 ABNORMAL BLOOD PRESSURE (p.285), row III",
}


def blood_pressures(text: str) -> List[Tuple[int, int]]:
    """Readings like '165/112', 'BP 150 over 95'. Only numbers near a BP word (or written as mmHg) count, so '1/2 tablet' or dates do not."""
    out = []
    for m in _BP.finditer(text or ""):
        window = text[max(0, m.start() - 25): m.end() + 10]
        if not _BP_CONTEXT.search(window):
            continue
        s, d = int(m.group(1)), int(m.group(2))
        if 50 <= s <= 300 and 20 <= d <= 200 and d < s:
            out.append((s, d))
    return out


def _over(bp: Tuple[int, int], s: int, d: int) -> bool:
    return bp[0] > s or bp[1] > d


def _hit(rid: str, sev: str, bp: Tuple[int, int]) -> RedFlagHit:
    return RedFlagHit(rid, f"{bp[0]}/{bp[1]}", "mixed", sev, "rule", False)


def vitals_hits(texts: List[str], pregnant_hint: Optional[bool] = None) -> List[RedFlagHit]:
    joined = " . ".join(t for t in texts if t)
    bps = blood_pressures(joined)
    if not bps:
        return []
    bp = max(bps)
    if _POSTPARTUM.search(joined) and _PP_ECLAMPSIA.search(joined) and (bp[0] >= 140 or bp[1] >= 90):
        return [_hit("RF-BP-POSTPARTUM-ECLAMPSIA", "URGENT", bp)]
    pregnant = pregnant_hint if pregnant_hint is not None else bool(_PREGNANT.search(joined))
    ga = [int(x) for x in _GA.findall(joined) if 4 <= int(x) <= 44] if pregnant else []
    if pregnant and (not ga or max(ga) > 20):
        if _over(bp, 160, 110) and _ROW_V.search(joined):
            return [_hit("RF-BP-SEVERE-PREECLAMPSIA", "URGENT", bp)]
        if _over(bp, 140, 90) and _ROW_VIII.search(joined):
            return [_hit("RF-BP-PREECLAMPSIA", "WATCH", bp)]
        return []
    if _CHEST_PAIN.search(joined) and _CHEST_WITH.search(joined) and _over(bp, 180, 110):
        return [_hit("RF-BP-CHEST-PAIN", "URGENT", bp)]
    if _HEADACHE_DIZZY.search(joined) and _over(bp, 160, 100):
        return [_hit("RF-BP-SEVERE-HYPERTENSION", "URGENT", bp)]
    return []
