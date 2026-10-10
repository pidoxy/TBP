"""Clinical-support pipeline (FR-CLN-*): extract → retrieve (top-5) → support. Every condition / investigation / medication
item must cite retrieved material (ids → refs built from metadata); uncited items are dropped, never shown."""
from __future__ import annotations

import re
import time

from ..safety import RedFlagMatcher, floor_for_flags
from . import prompts
from .dose_guard import guard_text
from .llm import LLM
from .rag import Retriever

_SPLIT = re.compile(r"[,;/\n]+|\band\b", re.I)


def allergy_terms_in(allergies: str | None, *texts: str) -> list[str]:
    """Allergy words from the patient record that appear in generated text (triage side of FR-CLN-06 / FR-TRI-05)."""
    if not allergies: return []
    hay = " ".join(texts).lower()
    toks = [t.strip().lower().split("(")[0].strip() for t in _SPLIT.split(allergies)]
    return list(dict.fromkeys(a for a in toks if len(a) >= 4 and a in hay))


def allergy_conflicts(allergies: str | None, meds: list[dict]) -> list[str]:
    """Deterministic allergy ↔ medication cross-check (FR-CLN-06). Substring match on drug-ish tokens."""
    if not allergies:
        return []
    toks = [t.strip().lower() for t in _SPLIT.split(allergies) if len(t.strip()) >= 4]
    out = []
    for m in meds:
        hay = f"{m.get('drug_class_or_info', '')} {m.get('details', '')}".lower()
        for a in toks:
            if a.split("(")[0].strip() and a.split("(")[0].strip() in hay:
                out.append(f"Allergy conflict: patient reports allergy to '{a}' but the suggestion mentions it ({m.get('drug_class_or_info')}).")
    return list(dict.fromkeys(out))


class ClinicalEngine:
    def __init__(self, llm: LLM, retriever: Retriever, matcher: RedFlagMatcher, settings, kb_version: str):
        self.llm, self.retriever, self.matcher, self.settings, self.kb_version = llm, retriever, matcher, settings, kb_version

    def turn(self, req: dict) -> dict:
        t0 = time.perf_counter()
        text, manual = req["text"].strip(), req.get("manual_context")
        history_user = [m["text"] for m in req.get("history", []) if m["role"] == "user"]
        full = " . ".join(history_user + [text])
        info = self.llm.complete_json("clinical_extract", *prompts.clinical_extract_prompt(full, manual), {"text": full})
        for k in ("presenting_symptoms", "relevant_medical_history", "relevant_family_history", "social_history_highlights",
                  "current_medications_mentioned", "key_examination_findings_verbalized", "allergies_mentioned"):
            info[k] = [str(x) for x in (info.get(k) or [])]
        info["symptom_details"] = {str(k): str(v) for k, v in (info.get("symptom_details") or {}).items()}

        queries = list(info["presenting_symptoms"]) + [w for w in (manual or "").lower().split() if len(w) > 2]
        ctx0 = req.get("patient_context") or {}
        entries = self.retriever.retrieve(queries, top_k=5, age_years=(ctx0["age_months"] / 12 if ctx0.get("age_months") is not None else ctx0.get("age_years")), sex=ctx0.get("gender"))
        mx, mr = self.settings.retrieval_max_distance, self.settings.retrieval_min_relevance
        entries = [e for e in entries if (e.distance is None or e.distance <= mx) and (e.relevance is None or e.relevance >= mr)]
        by_id = {e.id: e for e in entries}

        docs = req.get("document_snippets", [])
        sup = self.llm.complete_json(
            "clinical_support", *prompts.clinical_support_prompt(info, entries, req.get("patient_context"), manual, docs),
            {"text": full, "symptoms": info["presenting_symptoms"], "guidelines": [{"id": e.id, "ref": e.ref} for e in entries]},
        )

        def cite(items: list[dict]) -> list[dict]:
            out = []
            for it in items or []:
                ids = [i for i in (it.get("source_ref") or []) if i in by_id] or [i for i in (it.get("source_ref") or []) if i in {e.ref for e in entries}]
                refs = [by_id[i].ref if i in by_id else i for i in ids]
                if refs:
                    out.append({**{k: str(v) for k, v in it.items() if k != "source_ref"}, "source_ref": refs})
            return out

        conds = cite(sup.get("potential_conditions")); invs = cite(sup.get("suggested_investigations")); meds = cite(sup.get("medication_considerations_info"))
        # Dose guard (HZ-24): generated text may not carry doses that are absent from the retrieved sources.
        src_text = "\n".join(e.text for e in entries); ptr = "See the cited source for dosing."; replaced = 0
        for lst, keys in ((conds, ("reasoning",)), (invs, ("rationale",)), (meds, ("details", "drug_class_or_info"))):
            for it in lst:
                for k in keys:
                    if k in it:
                        it[k], n = guard_text(it[k], src_text, ptr); replaced += n
        hits = self.matcher.check(full, manual or "")
        alerts = [f"Red flag: {h.id.replace('RF-', '').replace('-', ' ').lower()} ('{h.matched}')" for h in hits if not h.negated]
        alerts += [str(a) for a in (sup.get("alerts_and_flags") or [])]
        rule_alerts = allergy_conflicts((req.get("patient_context") or {}).get("allergies"), meds)
        summary = str(sup.get("differential_summary_for_doctor", "")).strip() or "No summary available."
        if not entries:
            summary = "No supporting knowledge-base entries were retrieved; suggestions are withheld. " + summary
        out = {
            "schemaVersion": 1, "mode": "clinical_support", "transcript": full, "extracted_clinical_info": info,
            "manual_context_provided": manual,
            "retrieved_documents_summary": [{"source_type": e.source_type, "source_name": e.source_name, "hint": e.case, "score": e.distance} for e in entries],
            "clinical_support_details": {
                "potential_conditions": conds, "suggested_investigations": invs, "medication_considerations_info": meds,
                "alerts_and_flags": alerts, "differential_summary_for_doctor": summary,
            },
            "historical_context_summary": [f"Used text from '{d['filename']}'" for d in docs], "documents_used": [{"documentId": d["document_id"], "filename": d["filename"]} for d in docs],
            "meta": {"models": {"extract": self.llm.model, "support": self.llm.model}, "promptVersion": self.settings.prompt_version, "kbVersion": self.kb_version, "doseGuardReplaced": replaced,
                     "latencyMs": {"total": int((time.perf_counter() - t0) * 1000)}},
        }
        if rule_alerts: out["rule_alerts"] = rule_alerts
        _ = floor_for_flags  # clinical output never changes urgency; red flags surface as alerts
        return out
