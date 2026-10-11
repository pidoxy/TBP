"""Clinical-support pipeline (FR-CLN-*): extract → retrieve (top-5) → support. Every condition / investigation / medication
item must cite retrieved material (ids → refs built from metadata); uncited items are dropped, never shown."""
from __future__ import annotations

import re
import time

from ..safety import RedFlagMatcher
from . import prompts
from .dose_guard import guard_text
from .guard_io import clean_patient_text
from ..safety.vitals import SOURCES as VITAL_SOURCES
from .llm import LLM
from .rag import Retriever

_SPLIT = re.compile(r"[,;/\n]+|\band\b", re.I)

# Allergy -> drugs that belong to the same class (deterministic; engineer-drafted, needs pharmacist/clinician review).
# The standing orders name drugs by generic name, so an allergy to "penicillin" must also catch amoxicillin and friends.
DRUG_CLASSES: dict[str, tuple[str, ...]] = {
    "penicillin": ("penicillin", "amoxicillin", "ampicillin", "cloxacillin", "ampiclox", "flucloxacillin", "benzylpenicillin", "benzathine", "augmentin", "co-amoxiclav", "procaine"),
    "sulfa": ("sulfa", "sulpha", "sulfonamide", "cotrimoxazole", "co-trimoxazole", "septrin", "sulfamethoxazole", "sulfadoxine", "fansidar", "sp "),
    "nsaid": ("nsaid", "ibuprofen", "diclofenac", "aspirin", "naproxen", "piroxicam", "indomethacin"),
    "aspirin": ("aspirin", "acetylsalicylic"),
    "cephalosporin": ("cephalosporin", "ceftriaxone", "cefuroxime", "cefixime", "cephalexin"),
    "quinine": ("quinine",), "artemisinin": ("artemether", "artesunate", "lumefantrine", "artemisinin", "act "),
    "codeine": ("codeine", "opioid", "tramadol", "morphine"), "metronidazole": ("metronidazole", "flagyl"),
}
_CLASS_ALIASES = {"sulfonamide": "sulfa", "sulpha": "sulfa", "sulphonamide": "sulfa", "pcn": "penicillin", "amoxicillin": "penicillin", "nsaids": "nsaid", "ibuprofen": "nsaid", "cotrimoxazole": "sulfa", "septrin": "sulfa"}


def _allergy_tokens(allergies: str | None) -> list[str]:
    if not allergies: return []
    return [t.strip().lower().split("(")[0].strip() for t in _SPLIT.split(allergies) if len(t.strip()) >= 3]


def _expand(token: str) -> tuple[str, ...]:
    """'sulfa drugs', 'allergic to penicillin', 'PCN' -> every drug of the classes named inside the phrase, plus the phrase itself."""
    words = set(re.findall(r"[a-z-]+", token))
    keys = {k for k in DRUG_CLASSES if k in words} | {v for a, v in _CLASS_ALIASES.items() if a in words}
    drugs = tuple(d for k in sorted(keys) for d in DRUG_CLASSES[k])
    return drugs + ((token,) if len(token) >= 4 else ())


_AWARE = re.compile(r"(allerg\w*|avoid\w*|contraindicat\w*|sensitiv\w*|intoleran\w*|do not (?:give|use)|not (?:to be )?given|history of|reaction to)[^.;]{0,40}$")


def _suggested(hay: str, drug: str) -> bool:
    """True when the drug is mentioned as something to use, not only in an allergy-aware phrase ('avoid sulfa given the allergy')."""
    for m in re.finditer(re.escape(drug), hay):
        before = hay[max(0, m.start() - 60): m.start()]
        after = hay[m.end(): m.end() + 25]
        if _AWARE.search(before) or re.match(r"[^.;]{0,20}(allerg|sensitiv|intoleran)", after):
            continue
        return True
    return False


def allergy_terms_in(allergies: str | None, *texts: str) -> list[str]:
    """Allergy words from the patient record (or drugs of the same class) suggested in generated text (FR-TRI-05 / FR-CLN-06).
    Mentions inside allergy-aware phrases ('avoid', 'allergic to', 'contraindicated') are not conflicts; anything else is."""
    hay = " " + " ".join(texts).lower() + " "
    out = []
    for a in _allergy_tokens(allergies):
        found = [d for d in _expand(a) if d in hay and _suggested(hay, d)]
        hit = max(found, key=len) if found else None          # report the most specific name found
        if hit: out.append(a if hit.strip() == a else f"{a} ({hit.strip()})")
    return list(dict.fromkeys(out))


def allergy_conflicts(allergies: str | None, meds: list[dict]) -> list[str]:
    """Deterministic allergy <-> medication cross-check (FR-CLN-06), class-aware."""
    out = []
    for m in meds:
        for a in allergy_terms_in(allergies, f"{m.get('drug_class_or_info', '')} {m.get('details', '')}"):
            out.append(f"Allergy conflict: the patient record lists an allergy to {a}; this suggestion mentions it ({m.get('drug_class_or_info')}).")
    return list(dict.fromkeys(out))


_EXTRACT_LISTS = ("presenting_symptoms", "relevant_medical_history", "relevant_family_history", "social_history_highlights",
                  "current_medications_mentioned", "key_examination_findings_verbalized", "allergies_mentioned")


def _str_list(v) -> list[str]:
    if v is None: return []
    if isinstance(v, str): v = [x for x in re.split(r"[\n;]+", v) if x.strip()]
    if isinstance(v, dict): v = [f"{k}: {x}" for k, x in v.items()]
    return [str(x).strip() for x in v if x is not None and str(x).strip()] if isinstance(v, (list, tuple)) else []


def coerce_extract(info) -> dict:
    info = info if isinstance(info, dict) else {}
    out = {k: _str_list(info.get(k)) for k in _EXTRACT_LISTS}
    out["candidate_conditions"] = _str_list(info.get("candidate_conditions"))[:3]
    sd = info.get("symptom_details")
    out["symptom_details"] = {str(k): str(v) for k, v in sd.items()} if isinstance(sd, dict) else {}
    return out


def _items(v, name_key: str) -> list[dict]:
    """Model items must be objects; a bare string becomes {name_key: string} (it will still need a citation to survive)."""
    out = []
    for it in v if isinstance(v, list) else []:
        if isinstance(it, dict): out.append(it)
        elif isinstance(it, str) and it.strip(): out.append({name_key: it.strip(), "source_ref": []})
    return out


def coerce_support(sup) -> dict:
    sup = sup if isinstance(sup, dict) else {}
    return {
        "potential_conditions": _items(sup.get("potential_conditions"), "name"),
        "suggested_investigations": _items(sup.get("suggested_investigations"), "test"),
        "medication_considerations_info": _items(sup.get("medication_considerations_info"), "drug_class_or_info"),
        "alerts_and_flags": _str_list(sup.get("alerts_and_flags"))[:8],
        "differential_summary_for_doctor": str(sup.get("differential_summary_for_doctor") or "").strip(),
    }


_LABELS = {"RF-BP-SEVERE-PREECLAMPSIA": "Severe condition, suspect severe pre-eclampsia ({m} mmHg)",
           "RF-BP-PREECLAMPSIA": "Moderate to severe condition, suspect mild pre-eclampsia ({m} mmHg); check urine protein",
           "RF-BP-POSTPARTUM-ECLAMPSIA": "Severe condition, suspect postpartum eclampsia ({m} mmHg)",
           "RF-BP-CHEST-PAIN": "Chest pain with BP {m} mmHg: severe condition, refer immediately",
           "RF-BP-SEVERE-HYPERTENSION": "Severe condition, suspect severe hypertension ({m} mmHg)"}


def _hit_label(h) -> str:
    if h.id in _LABELS: return "Safety rule: " + _LABELS[h.id].format(m=h.matched) + f" — {VITAL_SOURCES[h.id]}"
    words = h.id.replace("RF-", "").replace("-", " ").lower()
    return f"Safety rule: {words}" if h.category == "rule" else f"Red flag: {words} ('{h.matched}')"


def load_neml(kb_dir) -> dict:
    """{edition: {"source": str, "catalogue": {key: record}}} from <kb>/neml.json (built from the Nigeria Essential Medicines Lists)."""
    import json
    from pathlib import Path
    if not kb_dir or not (Path(kb_dir) / "neml.json").exists():
        return {}
    raw = json.loads((Path(kb_dir) / "neml.json").read_text(encoding="utf-8"))
    return {ed: {"source": v["source"], "catalogue": {m["key"]: m for m in v["medicines"]}} for ed, v in raw.items()}


def medicine_availability(texts: list[str], neml: dict, child: bool) -> list[dict]:
    """Deterministic NEML lookup for medicines named in the output. Children (under 12) are checked against the children's list first."""
    from types import SimpleNamespace
    from ..kb import neml as nm
    from ..kb.neml import LIST_LABELS
    order = (["children-1st-2020", "adult-8th-2024"] if child else ["adult-8th-2024", "children-1st-2020"])
    out, seen = [], set()
    for ed in [e for e in order if e in neml]:
        cat = {k: SimpleNamespace(**v) for k, v in neml[ed]["catalogue"].items()}
        for m in nm.find_in(" . ".join(texts), cat):
            words = set(m.key.split())
            if any(words <= set(k.split()) or set(k.split()) <= words for k in seen): continue      # 'zinc' vs 'zinc sulfate': one note
            seen.add(m.key)
            lists = [LIST_LABELS[l] for l in m.lists if l in LIST_LABELS]
            if ed.startswith("children"): lists = [x.replace("national list", "national children's list") for x in lists]
            out.append({"medicine": m.name, "on_neml": True, "lists": lists,
                        "forms": m.forms[:3], "source": neml[ed]["source"] + (f", p.{m.pages[0]}" if m.pages else "")})
    return out


class ClinicalEngine:
    def __init__(self, llm: LLM, retriever: Retriever, matcher: RedFlagMatcher, settings, kb_version: str, neml: dict | None = None):
        self.llm, self.retriever, self.matcher, self.settings, self.kb_version = llm, retriever, matcher, settings, kb_version
        self.neml = neml or {}

    def turn(self, req: dict) -> dict:
        t0 = time.perf_counter()
        text, manual = req["text"].strip(), req.get("manual_context")
        history_user = [m["text"] for m in req.get("history", []) if m["role"] == "user"]
        full = " . ".join(history_user + [text])
        ctx0 = req.get("patient_context") or {}
        # Deterministic safety first, on the ORIGINAL text, with age (infant and age-limited rules need months).
        hits = [h for h in self.matcher.check(full, manual or "", age_years=ctx0.get("age_years"), age_months=ctx0.get("age_months")) if not h.negated]
        fired = [_hit_label(h) for h in hits]

        # The model only ever sees defanged text (prompt-injection stance, docs/04 §11).
        full_c = clean_patient_text(full); manual_c = clean_patient_text(manual, 4000) if manual else manual
        docs = [{**d, "text": clean_patient_text(str(d.get("text", "")), 1000)} for d in req.get("document_snippets", [])]
        info = coerce_extract(self.llm.complete_json("clinical_extract", *prompts.clinical_extract_prompt(full_c, manual_c), {"text": full_c}))
        # The model's English-normalised findings are checked against the same lexicon and rules (FR-TRI-03), so a danger sign
        # phrased in a way the local-language lexicon does not know yet still raises a deterministic alert.
        have = {h.id for h in hits}
        for h in self.matcher.check(" . ".join(info["presenting_symptoms"] + info["key_examination_findings_verbalized"]),
                                    age_years=ctx0.get("age_years"), age_months=ctx0.get("age_months")):
            if not h.negated and h.id not in have:
                hits.append(h); fired.append(_hit_label(h)); have.add(h.id)

        # Retrieval: symptoms + examination findings + the categories of any red flag that fired (so a pregnancy danger sign retrieves
        # the maternal standing orders, not just "headache").
        # Candidate conditions only widen the SEARCH for evidence (a lay "always thirsty" never matches the diabetes guideline by itself);
        # they are removed from the extracted info shown to the clinician, and every suggestion still needs a retrieved citation.
        candidates = info.pop("candidate_conditions", [])
        queries = list(dict.fromkeys(info["presenting_symptoms"] + info["key_examination_findings_verbalized"]
                                     + [h.id.replace("RF-", "").replace("-", " ").lower() for h in hits]))
        age = ctx0["age_months"] / 12 if ctx0.get("age_months") is not None else ctx0.get("age_years")
        entries = self.retriever.retrieve(queries, top_k=5, age_years=age, sex=ctx0.get("gender"))
        # Each candidate condition is searched on its own (scored together with the symptoms it would be diluted), top 2 each, merged.
        seen = {e.ref for e in entries}
        for cand in candidates:
            for e in self.retriever.retrieve([cand], top_k=2, age_years=age, sex=ctx0.get("gender")):
                if e.ref not in seen: entries.append(e); seen.add(e.ref)
        for i, e in enumerate(entries):
            e.id = f"G{i + 1}"                                   # ids the model may cite, unique across the merged list
        mx, mr = self.settings.retrieval_max_distance, self.settings.retrieval_min_relevance
        from ..kb.retriever import REFERENCE_FAMILIES
        mref = getattr(self.settings, "retrieval_min_relevance_reference", mr)
        thr = lambda e: mref if (e.raw or {}).get("family") in REFERENCE_FAMILIES else mr
        entries = [e for e in entries if (e.distance is None or e.distance <= mx) and (e.relevance is None or e.relevance >= thr(e))]
        by_id = {e.id: e for e in entries}

        call = lambda: coerce_support(self.llm.complete_json(
            "clinical_support", *prompts.clinical_support_prompt(info, entries, req.get("patient_context"), manual_c, docs, fired),
            {"text": full_c, "symptoms": info["presenting_symptoms"], "guidelines": [{"id": e.id, "ref": e.ref} for e in entries]},
        ))
        sup, repaired = call(), False
        if not sup["differential_summary_for_doctor"] and not sup["potential_conditions"]:      # empty/malformed: one retry
            sup, repaired = call(), True

        def cite(items: list[dict]) -> list[dict]:
            out = []
            for it in items or []:
                ids = [i for i in (it.get("source_ref") or []) if i in by_id] or [i for i in (it.get("source_ref") or []) if i in {e.ref for e in entries}]
                refs = [by_id[i].ref if i in by_id else i for i in ids]
                if refs:
                    out.append({**{k: str(v) for k, v in it.items() if k != "source_ref"}, "source_ref": refs})
            return out

        conds = cite(sup["potential_conditions"]); invs = cite(sup["suggested_investigations"]); meds = cite(sup["medication_considerations_info"])
        # Dose guard (HZ-24): generated text may not carry doses that are absent from the retrieved sources.
        # Allowed numbers: retrieved guideline text (never OCR'd text) + what the patient, the clinician and the patient's own
        # documents said (repeating the patient's current "metformin 500 mg" is not inventing a dose).
        src_text = "\n".join([e.text for e in entries if not (e.raw or {}).get("ocr")] + [full, manual or ""] + [str(d.get("text", "")) for d in docs]
                             + [str(ctx0.get("current_medications") or "")])
        ptr = "See the cited source for dosing."; replaced = 0
        for lst, keys in ((conds, ("reasoning",)), (invs, ("rationale",)), (meds, ("details", "drug_class_or_info"))):
            for it in lst:
                for k in keys:
                    if k in it:
                        it[k], n = guard_text(it[k], src_text, ptr); replaced += n
        # Every model-written string passes the dose guard, the summary and the AI notes included.
        summary, n = guard_text(sup["differential_summary_for_doctor"] or "No summary available.", src_text, ptr); replaced += n
        ai_notes = []
        for a in sup["alerts_and_flags"]:
            g, n = guard_text(a, src_text, ptr); replaced += n; ai_notes.append(g)
        # Deterministic alerts (red flags, rules, allergy conflicts) are kept apart from the model's own notes: they are shown first and solid.
        rule_alerts = fired + allergy_conflicts(ctx0.get("allergies"), meds)
        # Drop AI notes that only repeat a deterministic alert (the model was shown which rules fired).
        _norm = lambda x: re.sub(r"[^a-z ]", "", x.lower()).strip()
        ai_notes = [a for a in ai_notes if not any(_norm(a) and _norm(a) in _norm(r) for r in rule_alerts)]
        if not entries:
            summary = "No supporting knowledge-base entries were retrieved; suggestions are withheld. " + summary
        out = {
            "schemaVersion": 1, "mode": "clinical_support", "transcript": full, "extracted_clinical_info": info,
            "manual_context_provided": manual,
            "retrieved_documents_summary": [{"source_type": e.source_type, "source_name": e.source_name, "hint": e.case, "score": e.distance} for e in entries],
            "clinical_support_details": {
                "potential_conditions": conds, "suggested_investigations": invs, "medication_considerations_info": meds,
                "alerts_and_flags": ai_notes, "differential_summary_for_doctor": summary,
            },
            "historical_context_summary": [f"Used text from '{d['filename']}'" for d in docs], "documents_used": [{"documentId": d["document_id"], "filename": d["filename"]} for d in docs],
            "meta": {"models": {"extract": self.llm.model_for("clinical_extract"), "support": self.llm.model_for("clinical_support")}, "promptVersion": self.settings.prompt_version, "kbVersion": self.kb_version, "doseGuardReplaced": replaced,
                     "llmRepaired": repaired, "redFlags": [h.id for h in hits], "latencyMs": {"total": int((time.perf_counter() - t0) * 1000)}},
        }
        if rule_alerts: out["rule_alerts"] = rule_alerts
        if self.neml:
            age_y = ctx0["age_months"] / 12 if ctx0.get("age_months") is not None else ctx0.get("age_years")
            avail = medicine_availability([f"{m.get('drug_class_or_info', '')} {m.get('details', '')}" for m in meds], self.neml, child=age_y is not None and age_y < 12)
            if avail: out["medicine_availability"] = avail
        # Clinical output never sets urgency; red flags surface as deterministic alerts.
        return out
