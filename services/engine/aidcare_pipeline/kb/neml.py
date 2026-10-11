"""Nigeria Essential Medicines List (adult 8th ed. 2024; children 1st ed. 2020) -> one record per medicine.

The NEML is a two-column list (medicine | dosage forms and strengths) grouped by therapeutic section, followed by the lists for each
level of care (PHC health centres, PHC clinics, health posts) and the products patent medicine vendors may sell. Each record says
which lists the medicine is on. The publisher's own text layer contains recognition errors ("Ivennectin", "S.3"), so strengths are
kept as written for display only: like OCR text, they are never allowed to validate a dose."""
from __future__ import annotations

import re
from dataclasses import dataclass, field

LIST_LABELS = {"main": "national list", "health_centre": "PHC health centres", "phc_clinic": "PHC clinics",
               "health_post": "health posts", "ppmv": "patent medicine vendors", "restricted": "restricted list"}
_LIST_MARKERS = [("PRIMARY HEALTH CARE LIST (HEALTH CENTRES)", "health_centre"), ("PRIMARY HEALTH CARE LIST (PRIMARY HEALTH CARE CLINIC)", "phc_clinic"),
                 ("PRIMARY HEALTH CARE LIST (HEALTH POSTS)", "health_post"), ("SOLD BY PATENT AND PROPRIETARY", "ppmv"),
                 ("APPENDIX 1", None), ("APPENDIX 2: RESTRICTED MEDICINES LIST", "restricted"), ("APPENDIX 3", None)]
_FORM = re.compile(r"\b(tablet|capsule|injection|oral liquid|oral suspension|syrup|powder|cream|ointment|eye drops?|suppository|solution|"
                   r"inhalation|lotion|gel|granules|drops|pessary|patch|implant|vaginal|dispersible|chewable|spray|sachet|infusion)\b", re.I)
_SECTION = re.compile(r"^\s*(?:[0-9S]{1,2}\.)+[0-9]*\s+([A-Z][A-Za-z ,()/&'-]{3,80})$")
_CAPS_HEAD = re.compile(r"^\s*([A-Z][A-Z ,&/()'-]{5,60})\s*$")


@dataclass
class Medicine:
    name: str
    forms: list[str] = field(default_factory=list)
    lists: set[str] = field(default_factory=set)
    sections: set[str] = field(default_factory=set)
    complementary: bool = False
    pages: set[int] = field(default_factory=set)
    edition: str = ""

    def key(self) -> str:
        return norm(self.name)


def norm(s: str) -> str:
    s = s.lower().replace("ivennectin", "ivermectin")
    s = re.sub(r"\(.*?\)", " ", s)
    s = re.sub(r"[^a-z+ ]", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _clean_name(s: str) -> str:
    return re.sub(r"[•*.\s]+$", "", re.sub(r"[•*]+", "", s)).strip()


def parse(pages: list[str], edition: str) -> dict[str, Medicine]:
    meds: dict[str, Medicine] = {}
    current_list: str | None = None; section = ""; complementary = False; cur: Medicine | None = None
    for pno, page in enumerate(pages, start=1):
        head = re.sub(r"\s+", " ", page[:400]).upper()
        if ("LIST OF MEDICINES" in head or "LIST OF DRUGS" in head) and "TABLE OF CONTENTS" not in head and current_list is None:
            current_list = "main"
        for marker, lst in _LIST_MARKERS:
            if marker in head and "TABLE OF CONTENTS" not in head:
                current_list = lst; complementary = False
        if current_list is None:
            continue
        for raw in page.split("\n"):
            if not raw.strip() or re.fullmatch(r"\s*\d{1,3}\s*", raw):
                continue
            m = _SECTION.match(raw)
            if m and ":" not in raw:
                section = m.group(1).strip().title(); complementary = False; cur = None; continue
            if re.search(r"complement", raw, re.I) and len(raw.strip()) < 30:
                complementary = True; cur = None; continue
            if _CAPS_HEAD.match(raw) and not _FORM.search(raw) and len(raw) - len(raw.lstrip()) < 6:
                section = _CAPS_HEAD.match(raw).group(1).strip().title(); cur = None; continue
            left = len(raw) - len(raw.lstrip())
            parts = re.split(r"\s{2,}", raw.strip(), maxsplit=1)
            if left <= 6 and len(parts) == 2 and _FORM.search(parts[1]):
                name = _clean_name(parts[0])
                if not name or len(name) > 70: continue
                key = norm(name)
                cur = meds.setdefault(key, Medicine(name=name, edition=edition))
                if parts[1].strip() not in cur.forms: cur.forms.append(parts[1].strip())
                cur.lists.add(current_list); cur.sections.add(section); cur.pages.add(pno)
                cur.complementary = cur.complementary or (complementary and current_list == "main")
            elif left <= 6 and len(parts) == 1 and current_list in ("health_post", "ppmv") and len(parts[0]) < 70 and not _FORM.search(parts[0]):
                # health-post and vendor lists often give just the product name on its own line
                name = _clean_name(parts[0])
                if re.match(r"^[A-Z][a-z]", name):
                    cur = meds.setdefault(norm(name), Medicine(name=name, edition=edition)); cur.lists.add(current_list); cur.pages.add(pno)
            elif left > 15 and cur is not None:
                txt = raw.strip()
                if _FORM.match(txt) or not cur.forms: cur.forms.append(txt)
                else: cur.forms[-1] += " " + txt
    return meds


# Names people actually write -> the NEML's generic name (engineer-drafted; pharmacist review pending).
ALIASES = {
    "cotrimoxazole": "sulfamethoxazole + trimethoprim", "co trimoxazole": "sulfamethoxazole + trimethoprim", "septrin": "sulfamethoxazole + trimethoprim",
    "coartem": "artemether + lumefantrine", "artemether lumefantrine": "artemether + lumefantrine",
    "augmentin": "amoxicillin + clavulanic acid", "co amoxiclav": "amoxicillin + clavulanic acid", "amoxiclav": "amoxicillin + clavulanic acid",
    "flagyl": "metronidazole", "aspirin": "acetylsalicylic acid", "acetaminophen": "paracetamol", "ors": "oral rehydration salts",
    "mgso": "magnesium sulfate", "magnesium sulphate": "magnesium sulfate", "zinc sulphate": "zinc sulfate", "ferrous sulphate": "ferrous salt",
    "salbutamol inhaler": "salbutamol", "ventolin": "salbutamol", "panadol": "paracetamol", "fansidar": "sulfadoxine + pyrimethamine",
}


def find_in(text: str, catalogue: dict[str, "Medicine"]) -> list["Medicine"]:
    """Medicines named in free text (generic names or common aliases). Longest names first, so 'amoxicillin + clavulanic acid'
    wins over 'amoxicillin'."""
    hay = " " + norm(text) + " "
    for alias, generic in ALIASES.items():
        if generic in catalogue: hay = hay.replace(" " + alias + " ", " " + generic + " ")
    out, used = [], []
    for key in sorted(catalogue, key=len, reverse=True):
        if len(key) < 4: continue
        i = hay.find(" " + key + " ")
        if i >= 0 and not any(a <= i < b for a, b in used):
            out.append(catalogue[key]); used.append((i, i + len(key) + 2))
    return out
