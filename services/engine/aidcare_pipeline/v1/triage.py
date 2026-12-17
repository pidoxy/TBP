"""Triage pipeline (FR-TRI-01…06, FR-MIX-*): safety first, then extract → retrieve → recommend, with the urgency floor
applied in code. The LLM can raise urgency but never lower it; citations come from retrieval metadata only."""
from __future__ import annotations

import time
from dataclasses import dataclass, replace

from ..safety import RedFlagMatcher, apply_urgency_floor, floor_for_flags, traffic_light_for
from ..safety.floor import URGENCY_ORDER
from ..safety.scope import evaluate as evaluate_scope, normalize_cadre, CADRE_LABEL
from . import prompts
from .langdetect import detect
from .referral import referral_for
from .spoken import spoken_text
from .dose_guard import guard, guard_text
from .clinical import allergy_terms_in
from .guard_io import clean_patient_text, coerce_recommendation, well_formed
from .llm import LLM
from .phrasebank import PhraseBank
from .rag import Entry, Retriever

URGENCY_LABEL = {
    "ROUTINE": "Routine care", "MONITOR": "Monitor at home", "REFER": "Refer to clinic for assessment",
    "URGENT": "Urgent referral to higher facility/hospital", "EMERGENCY": "Immediate emergency referral",
}
QUESTION_KEYS = ["QUESTION_DURATION", "QUESTION_SEVERITY", "QUESTION_OTHER"]
MIN_USER_TURNS = 2
MIN_WORDS_SUFFICIENT = 12


@dataclass
class Services:
    llm: LLM
    retriever: Retriever
    matcher: RedFlagMatcher
    phrases: PhraseBank
    settings: object
    kb_version: str


def _hit_contract(h) -> dict:
    return {"id": h.id, "matched": h.matched, "lang": h.lang, "severity": h.severity, "negated": h.negated}


def _retrieval_age(ctx: dict):
    """Fractional years when months are known (a 1-month-old is not a 0-day-old neonate and not a 9-month-old)."""
    m = ctx.get("age_months")
    return m / 12 if m is not None else ctx.get("age_years")


def _words(s: str) -> int:
    return len([w for w in s.split() if w.strip()])


class TriageEngine:
    def __init__(self, svc: Services):
        self.s = svc

    # -- helpers --------------------------------------------------------------------------
    def _lang_for_reply(self, setting: str, latest: str, all_user: str) -> tuple[str, list[str]]:
        """Mixed mode mirrors the language of the LATEST turn; very short replies ("three days") fall back to the whole conversation."""
        if setting != "mixed":
            return setting, []
        dom, detected, conf = detect(latest)
        if conf < 0.3 or not detected:
            dom2, detected2, _ = detect(all_user)
            return dom2, list(dict.fromkeys(detected + detected2))
        return dom, detected

    def _next_question(self, history: list[dict], lang: str) -> str | None:
        asked = {m["text"] for m in history if m["role"] == "assistant"}
        # find first question (in ANY language) not yet asked
        for key in QUESTION_KEYS:
            variants = set(self.s.phrases.entries[key].values())
            if not (variants & asked):
                return self.s.phrases.get(key, lang)
        return None

    def _sufficient(self, text: str, history: list[dict]) -> bool:
        user_turns = 1 + sum(1 for m in history if m["role"] == "user")
        words = _words(text) + sum(_words(m["text"]) for m in history if m["role"] == "user")
        return user_turns >= MIN_USER_TURNS or words >= MIN_WORDS_SUFFICIENT

    # -- main entry -----------------------------------------------------------------------
    def _public_view(self, final: str, lang: str, rec: dict) -> dict:
        """FR-PUB-06: three levels, one instruction, at most three steps, ALL from reviewed static phrases (never model text)."""
        ph = self.s.phrases
        level = "EMERGENCY" if final == "EMERGENCY" else ("MONITOR" if final in ("ROUTINE", "MONITOR") else "URGENT")
        if level == "EMERGENCY":
            instruction, steps = ph.get("EMERGENCY_GENERIC", lang), [ph.get("PUB_CALL_112", lang)]
        elif level == "URGENT":
            instruction = ph.get("URGENCY_SPOKEN_URGENT", lang) if final == "URGENT" else ph.get("URGENCY_SPOKEN_REFER", lang)
            lv = rec.get("referral_level")
            steps = [ph.get(f"GOTO_{lv}", lang)] if lv and f"GOTO_{lv}" in ph.entries else []
            steps.append(ph.get("PUB_CALL_112", lang))
        else:
            instruction, steps = ph.get("URGENCY_SPOKEN_MONITOR", lang), [ph.get("PUB_HOME_CARE", lang)]
        return {"level": level, "instruction": instruction, "steps": steps[:3], "language": lang}

    @staticmethod
    def _language_mismatch(lang: str, summary: str) -> bool:
        """The reply was requested in a non-English language but came back confidently English (model ignored the instruction)."""
        if lang == "en" or len(summary.split()) < 6: return False
        got, _, conf = detect(summary)
        return got == "en" and conf >= 0.6

    def turn(self, req: dict) -> dict:
        t0 = time.perf_counter(); stages: dict[str, int] = {}
        setting = req["language_setting"]
        text = req["text"].strip()
        history = req.get("history", [])
        manual = req.get("manual_context")
        user_texts = [m["text"] for m in history if m["role"] == "user"]
        all_user = " . ".join(user_texts + [text])

        pc = req.get("patient_context") or {}
        age = {"age_years": pc.get("age_years"), "age_months": pc.get("age_months")}
        hits = self.s.matcher.check(text, manual or "", *user_texts, **age)
        lang, detected = self._lang_for_reply(setting, text, all_user)
        stages["safety"] = int((time.perf_counter() - t0) * 1000)

        # Symptom extraction runs on EVERY turn, before deciding whether to ask a question: the model's English-normalised
        # symptoms are checked against the same lexicon and rules (FR-TRI-03: "runs on transcript AND extracted symptoms"),
        # so an emergency phrased in a way the local-language lexicon does not know yet is still caught, and never delayed
        # by a follow-up question. A misreading can only add a flag (raise urgency), never remove one.
        t = time.perf_counter()
        llm_text = clean_patient_text(all_user)          # red-flag matching above used the original; the model sees defanged text
        manual_c = clean_patient_text(manual, 4000) if manual else manual
        ext = self.s.llm.complete_json("extract_symptoms", *prompts.extract_prompt(llm_text), {"text": llm_text})
        symptoms = list(dict.fromkeys(str(x).strip().lower() for x in ext.get("symptoms", []) if str(x).strip()))
        if symptoms:
            have = {h.id for h in hits if not h.negated}
            for h in self.s.matcher.check(" . ".join(symptoms), **age):
                if not h.negated and h.id not in have:
                    hits.append(replace(h, lang="extracted")); have.add(h.id)
        live = [h for h in hits if not h.negated]
        floor = floor_for_flags(hits)
        stages["extract"] = int((time.perf_counter() - t) * 1000)

        # One focused question at a time; a live red flag always ends questioning (docs/06 §4.3).
        if not live and not self._sufficient(text, history):
            q = self._next_question(history, lang)
            if q:
                return {"status": "ASKING", "next_question": q, "language": lang, "red_flags": [_hit_contract(h) for h in hits]}

        if setting == "mixed" and ext.get("dominant_language") in ("en", "ha", "yo", "ig", "pcm"):
            _, _, conf = detect(all_user)
            if conf < 0.3: lang = ext["dominant_language"]

        # Retrieval: symptoms are English-normalised; the live red-flag categories also steer retrieval.
        t = time.perf_counter()
        queries = symptoms + [h.id.replace("RF-", "").replace("-", " ").lower() for h in live]
        ctx0 = req.get("patient_context") or {}
        raw_entries = self.s.retriever.retrieve(queries, top_k=3, age_years=_retrieval_age(ctx0), sex=ctx0.get("gender"))
        mx, mr = self.s.settings.retrieval_max_distance, self.s.settings.retrieval_min_relevance
        # Dense hits are filtered by distance; lexical hits by relevance (weak matches become "no matching standing order").
        entries = [e for e in raw_entries if (e.distance is None or e.distance <= mx) and (e.relevance is None or e.relevance >= mr)]
        stages["retrieve"] = int((time.perf_counter() - t) * 1000)

        # Scope-of-practice gate (FR-SCOPE-01): a worker may act only within their cadre's standing order.
        # Out of scope = the matched guidance belongs only to a higher cadre; the model never treats from it.
        cadre = normalize_cadre(req.get("cadre"))
        scope = evaluate_scope(cadre, entries)
        out_of_scope = scope.within_scope is False
        gen_entries = [] if out_of_scope else entries

        t = time.perf_counter()
        docs = req.get("document_snippets", [])
        docs_c = [{**d, "text": clean_patient_text(str(d.get("text", "")), 1000)} for d in docs]
        call = lambda: self.s.llm.complete_json(
            "recommend", *prompts.recommend_prompt(symptoms, gen_entries, req.get("patient_context"), manual_c, docs_c, setting, lang),
            {"text": llm_text, "symptoms": symptoms, "guidelines": [{"id": e.id} for e in gen_entries], "language": lang},
        )
        rec, repaired = coerce_recommendation(call()), False
        if not well_formed(rec):                          # malformed answer: one retry, then conservative defaults below
            rec, repaired = coerce_recommendation(call()), True
        stages["recommend"] = int((time.perf_counter() - t) * 1000)

        # Fail toward caution: an unknown/missing urgency is REFER, never ROUTINE.
        model_urg = rec["urgency_level"]                  # what the model said on its own, before any floor (kept for evaluation)
        llm_urg = model_urg or "REFER"
        by_id = {e.id: e for e in gen_entries}
        used = [by_id[i] for i in rec.get("used_guideline_ids", []) if i in by_id]   # citations ⊆ retrieved (HZ-03)
        summary = str(rec.get("summary_of_findings", "")).strip() or "Assessment could not be summarised; refer for assessment."
        actions = [str(a) for a in rec.get("recommended_actions_for_chw", [])] or ["1. Refer to the nearest clinic for assessment."]
        if not gen_entries and not out_of_scope:
            # No matching standing order: say so explicitly and never go below REFER (FR-TRI-04).
            summary = "No matching standing order was found for these symptoms. " + summary
            llm_urg, _ = apply_urgency_floor(llm_urg, "REFER")
            used = []
        if out_of_scope:
            llm_urg, _ = apply_urgency_floor(llm_urg, "REFER")   # beyond cadre: escalate, never treat here
        final, source = apply_urgency_floor(llm_urg, floor)
        # Dose guard (HZ-24): any dose/frequency in the generated text must appear verbatim in the cited source text.
        src_text = "\n".join(e.text for e in gen_entries if not (e.raw or {}).get("ocr"))   # OCR text never validates a dose
        pointer = "See the cited standing order for the correct treatment and dose." + (f" ({used[0].ref})" if used else "")
        actions, n1 = guard(actions, src_text, pointer)
        notes, n2 = guard([str(n) for n in rec.get("important_notes_for_chw", [])], src_text, pointer)
        summary, n3 = guard_text(summary, src_text, pointer)
        dose_replaced = n1 + n2 + n3

        # Deterministic allergy cross-check (FR-TRI-05): never relies on the model noticing. Raises a visible warning, never changes urgency.
        clash = allergy_terms_in(pc.get("allergies"), summary, *actions, *notes)
        if clash:
            notes = [f"ALLERGY WARNING: the patient record lists an allergy to {', '.join(clash)}, which is mentioned in this advice. Do not give it; refer for assessment."] + notes
        if out_of_scope:
            esc = scope.escalate_to_cadre
            summary = (f"Beyond {CADRE_LABEL.get(cadre, cadre)} scope: under the National Standing Orders this "
                       f"presentation is managed at {CADRE_LABEL.get(esc, esc)} level. ") + summary
            actions = [
                f"1. Do not start treatment here — this case is beyond {CADRE_LABEL.get(cadre, cadre)} scope.",
                f"2. Refer/escalate promptly to a {CADRE_LABEL.get(esc, esc)}, or the nearest facility that has one.",
                "3. Give safe interim care and danger-sign advice while arranging referral.",
            ]
            used = []
        recommendation: dict = {
            "summary_of_findings": summary, "recommended_actions_for_chw": actions,
            "key_guideline_references": [e.ref for e in used], "important_notes_for_chw": notes,
            "urgency_level": final, "urgency_label": URGENCY_LABEL[final], "traffic_light": traffic_light_for(final), "urgency_source": source,
        }
        recommendation.update(referral_for(final, [e.text for e in used]))
        if scope.within_scope is not None:
            recommendation["within_scope"] = scope.within_scope
        if out_of_scope:
            recommendation["escalate_to_cadre"] = scope.escalate_to_cadre
            recommendation["scope_basis"] = scope.basis
        if traffic_light_for(final) == "RED":
            instr = self.s.phrases.emergency(lang)
            if any(h.id == "RF-SELF-HARM" for h in live):
                instr += "\n" + self.s.phrases.get("CRISIS_SELF_HARM", lang)
            recommendation["emergency_instruction"] = instr
        elif final == "REFER":
            recommendation["important_notes_for_chw"].append(self.s.phrases.get("REFER_SOON", lang))

        recommendation["spoken_text"] = spoken_text(self.s.phrases, lang, final, recommendation.get("referral_level"), actions, recommendation.get("emergency_instruction"))
        care_note = str(rec.get("care_note_en", "")).strip() or f"Patient reports: {', '.join(symptoms) or 'unspecified symptoms'}. Urgency {final}."
        care_note += f"\nOriginal statement: {all_user}" if setting == "mixed" or lang != "en" else ""
        result = {
            "schemaVersion": 1, "mode": "chw_triage", "input_transcript": all_user, "language": lang if lang in ("en", "ha", "yo", "ig", "pcm") else "en",
            "extracted_symptoms": symptoms, "red_flags": [_hit_contract(h) for h in hits],
            "retrieved_guidelines_summary": [e.summary() for e in entries], "triage_recommendation": recommendation, "care_note_en": care_note,
            "documents_used": [{"documentId": d["document_id"], "filename": d["filename"]} for d in docs],
            "meta": {"models": {"extract": self.s.llm.model_for("extract_symptoms"), "recommend": self.s.llm.model_for("recommend")}, "promptVersion": self.s.settings.prompt_version,
                     "kbVersion": self.s.kb_version, "doseGuardReplaced": dose_replaced, "allergyConflicts": clash, "llmRepaired": repaired, "modelUrgency": model_urg, "ruleFloor": floor, "scopeDecision": {"cadre": cadre, "within": scope.within_scope, "escalateTo": scope.escalate_to_cadre}, "languageMismatch": self._language_mismatch(lang, summary), "latencyMs": {**stages, "total": int((time.perf_counter() - t0) * 1000)}},
        }
        if req.get("public"): result["public_view"] = self._public_view(final, lang, recommendation)
        if cadre: result["cadre"] = cadre
        if detected: result["languages_detected"] = detected
        ctx = req.get("patient_context")
        if ctx is not None:
            result["patient_context_used"] = {
                "has_medical_history": bool(ctx.get("medical_history")), "has_allergies": bool(ctx.get("allergies")),
                "has_current_medications": bool(ctx.get("current_medications")), "historical_documents_count": len(docs),
            }
        return {"status": "COMPLETE", "result": result}
