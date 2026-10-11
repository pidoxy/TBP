#!/usr/bin/env python3
"""Stage a clean demo clinic in the LOCAL dev database for the how-to video.

It creates "Kawo Primary Health Centre (demo)" with a health worker, a clinician and named patients, and copies real AI
consultations (recorded live against the real providers) into it, so the video shows real answers without spending API
credit. Re-running replaces the demo clinic. Never point this at a shared or production database.

  python promo/video/stage_demo.py [--db aidcare_core_dev]
Sign-in for the demo staff: promo-chw@demo.aidcare.test / promo-clinician@demo.aidcare.test, same password as the dev seed."""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import uuid

ORG_NAME = "Kawo Primary Health Centre (demo)"
SOURCE_USERS = {"CHW": "chw@demo.aidcare.test", "CLINICIAN": "clinician@demo.aidcare.test"}
STAFF = {"CHW": ("promo-chw@demo.aidcare.test", "Hauwa", "Ibrahim"), "CLINICIAN": ("promo-clinician@demo.aidcare.test", "Ngozi", "Okafor")}

# patient key -> (first, last, date of birth, gender, extra columns)
PATIENTS = {
    "fatima": ("Fatima", "Yusuf", "1999-03-02", "FEMALE", {"phoneNumber": "0803 000 1123", "preferredLanguage": "HA"}),
    "tolu": ("Tolu", "Adeyemi", "2024-06-01", "FEMALE", {"preferredLanguage": "YO"}),
    "chidera": ("Chidera", "Eze", "2024-05-12", "FEMALE", {"allergies": "penicillin", "preferredLanguage": "EN"}),
    "blessing": ("Blessing", "Okon", "2023-11-20", "FEMALE", {"preferredLanguage": "PCM"}),
    "halima": ("Halima", "Sani", "1999-03-02", "FEMALE", {"allergies": "sulfa drugs", "medicalHistory": "G2P1, 30 weeks pregnant"}),
    "musa": ("Musa", "Garba", "1971-08-14", "MALE", {"medicalHistory": "Hypertension", "preferredLanguage": "HA"}),
    "aminat": ("Aminat", "Lawal", "1992-01-30", "FEMALE", {"preferredLanguage": "YO"}),
    "grace": ("Grace", "Udo", "1964-09-05", "FEMALE", {"preferredLanguage": "EN"}),
}

# source consultation (real AI, recorded live 2026-10-11) -> (patient key, owner role, language setting shown)
CONSULTATIONS = {
    "49b8b7ae-1678-4779-a6b4-c8dac8a4f99e": ("fatima", "CHW", "HA"),      # Hausa chest pain + cannot breathe -> Act now
    "d1e3590c-ee23-40e4-8744-83f89196b447": ("tolu", "CHW", "YO"),        # Yoruba diarrhoea, sunken eyes -> severe dehydration
    "afb1f4c5-6c00-465c-a582-106dab6b7152": ("chidera", "CHW", "EN"),     # fever + fast breathing + chest indrawing
    "5c670789-2ac9-4833-a981-8f3b69e26ad3": ("chidera", "CHW", "EN"),     # cough: guided follow-up questions
    "fe240c7e-96a4-4dc5-acc8-ad326353ffe6": ("blessing", "CHW", "PCM"),      # spoken Pidgin (voice note)
    "a2e720a7-5f06-4dfc-b269-23a57656390c": ("halima", "CLINICIAN", "EN"),  # clinical support with a lab report PDF
}


def q(v) -> str:
    if v is None: return "NULL"
    return "'" + str(v).replace("'", "''") + "'"


def psql(db: str, sql: str, *, rows: bool = False) -> str:
    r = subprocess.run(["psql", "-d", db, "-v", "ON_ERROR_STOP=1", "-At", "-c", sql] if rows else ["psql", "-d", db, "-v", "ON_ERROR_STOP=1", "-q"],
                       input=None if rows else sql, capture_output=True, text=True)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout


def main() -> int:
    ap = argparse.ArgumentParser(); ap.add_argument("--db", default="aidcare_core_dev"); a = ap.parse_args()
    if any(x in a.db for x in ("prod", "neon")): sys.exit("refusing: local dev database only")
    src = {}
    for role, email in SOURCE_USERS.items():
        row = psql(a.db, f"select row_to_json(u) from users u where email={q(email)}", rows=True).strip()
        if not row: sys.exit(f"source user {email} not found (run the dev stack / e2e setup first)")
        src[role] = json.loads(row)
    missing = [c for c in CONSULTATIONS if not psql(a.db, f"select 1 from consultations where id={q(c)}", rows=True).strip()]
    if missing: sys.exit(f"source consultations missing: {missing}")

    pats = {k: str(uuid.uuid4()) for k in PATIENTS}
    sql = ["BEGIN;"]
    # Re-running reuses the demo clinic and its staff (the audit log is append-only, so they cannot be deleted) and replaces
    # only its patients and consultations.
    org = psql(a.db, f"select id from organizations where name={q(ORG_NAME)}", rows=True).strip()
    staff = {}
    if org:
        for t in ("review_flags", "invites", "chats", "patient_documents", "consultations", "patients"):
            sql.append(f'DELETE FROM {t} WHERE "organizationId"={q(org)};')
        for role, (email, *_r) in STAFF.items():
            staff[role] = psql(a.db, f"select id from users where email={q(email)}", rows=True).strip()
    else:
        org = str(uuid.uuid4())
        sql.append(f'INSERT INTO organizations (id, name, description, plan, status, "createdAt", "updatedAt") SELECT {q(org)}, {q(ORG_NAME)}, \'Demo clinic for the how-to video\', plan, status, now(), now() FROM organizations WHERE id={q(src["CHW"]["organizationId"])};')
    for role, (email, first, last) in STAFF.items():
        if staff.get(role): continue
        staff[role] = str(uuid.uuid4()); s = src[role]
        sql.append(f'INSERT INTO users (id, "organizationId", email, "passwordHash", "firstName", "lastName", role, status, "emailVerifiedAt", "preferredLanguage", "failedLogins", "createdAt", "updatedAt") '
                   f'VALUES ({q(staff[role])}, {q(org)}, {q(email)}, {q(s["passwordHash"])}, {q(first)}, {q(last)}, {q(role)}, \'ACTIVE\', now(), {q(s.get("preferredLanguage") or "EN")}, 0, now(), now());')
    for k, (first, last, dob, gender, extra) in PATIENTS.items():
        cols = {"firstName": first, "lastName": last, "dateOfBirth": dob, "gender": gender, **extra}
        sql.append(f'INSERT INTO patients (id, "organizationId", {", ".join(chr(34) + c + chr(34) for c in cols)}, "consentDataUse", "consentAudioRetention", "consentRecordedAt", "consentRecordedById", "consentRecordedByName", "isActive", "createdAt", "updatedAt") '
                   f'VALUES ({q(pats[k])}, {q(org)}, {", ".join(q(v) for v in cols.values())}, true, false, now(), {q(staff["CHW"])}, \'Hauwa Ibrahim\', true, now(), now());')
    by_source: dict[str, str] = {}
    for cid, (pk, role, lang) in CONSULTATIONS.items():
        new = by_source[cid] = str(uuid.uuid4())
        sql.append(f'INSERT INTO consultations (id, "organizationId", "patientId", "consultantId", title, mode, "languageSetting", status, "escalatedAt", "startedAt", "endedAt", "createdAt", "updatedAt") '
                   f'SELECT {q(new)}, {q(org)}, {q(pats[pk])}, {q(staff[role])}, title, mode, {q(lang)}, status, "escalatedAt", "startedAt", "endedAt", "createdAt", "updatedAt" FROM consultations WHERE id={q(cid)};')
        sql.append(f'INSERT INTO chats (id, "organizationId", "consultationId", "clientMsgId", sender, "authorId", "inputType", "userMessage", "manualContext", language, "dominantLanguage", "triageData", "clinicalData", "urgencyLevel", "trafficLight", "urgencySource", "reviewState", "translations", "asrProvider", "asrModel", "asrLatencyMs", "asrFallbackUsed", "llmModel", "promptVersion", "kbVersion", "engineLatencyMs", "createdAt") '
                   f'SELECT gen_random_uuid(), {q(org)}, {q(new)}, "clientMsgId" || \'-demo\', sender, CASE WHEN "authorId" IS NULL THEN NULL ELSE {q(staff[role])}::uuid END, "inputType", "userMessage", "manualContext", language, "dominantLanguage", "triageData", "clinicalData", "urgencyLevel", "trafficLight", "urgencySource", "reviewState", "translations", "asrProvider", "asrModel", "asrLatencyMs", "asrFallbackUsed", "llmModel", "promptVersion", "kbVersion", "engineLatencyMs", "createdAt" FROM chats WHERE "consultationId"={q(cid)};')
        if pk == "halima":   # the lab report the clinical answer used
            sql.append(f'INSERT INTO patient_documents (id, "organizationId", "patientId", "consultationId", "originalFilename", "mimeType", "sizeBytes", "storageKey", status, "extractedText", "ocrProvider", "errorMessage", "uploadedById", "uploadedAt", "processedAt") '
                       f'SELECT gen_random_uuid(), {q(org)}, {q(pats[pk])}, NULL, \'antenatal-labs.pdf\', "mimeType", "sizeBytes", "storageKey", status, "extractedText", "ocrProvider", "errorMessage", {q(staff[role])}, "uploadedAt", "processedAt" '
                       f'FROM patient_documents WHERE "patientId"=(select "patientId" from consultations where id={q(cid)});')
    sql.append("COMMIT;")
    psql(a.db, "\n".join(sql))
    out = psql(a.db, f'select p."firstName"||\' \'||p."lastName", c.mode, c."languageSetting", c.id from consultations c join patients p on p.id=c."patientId" where c."organizationId"={q(org)} order by c."createdAt"', rows=True)
    print(f"demo clinic {org}\n{out}")
    json.dump({"org": org, "consultations": by_source, "patients": pats}, open(__file__.rsplit("/", 1)[0] + "/.demo.json", "w"), indent=1)
    return 0


if __name__ == "__main__":
    sys.exit(main())
