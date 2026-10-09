"""Lay-language → clinical expansion for queries (engineering heuristic; clinician review adds/edits entries, docs/14).
Phrases are matched on the lower-cased query; the canonical terms are APPENDED (original words are kept)."""
from __future__ import annotations

import re

SYNONYM_VERSION = "2"
_RAW: dict[str, str] = {
    "throwing up|throw up|puking|puke|vomit": "vomiting vomit",
    "loose stool|runny stool|watery stool|running stomach|passing stool often|frequent stool|loose motion": "diarrhoea diarrhea",
    "hot body|body hot|high temperature|temperature|feverish|burning up": "fever",
    "fits|fit|seizure|seizures|convuls": "convulsion convulsions",
    "fast breathing|breathing fast|short of breath|shortness of breath|cannot breathe|can't breathe|hard to breathe|breathless|wheez": "difficult breathing breathing fast pneumonia",
    "tummy|belly|stomach|abdominal": "abdomen abdominal pain",
    "pale|pallor|looks white|anaemia|anemia|no blood": "pallor anaemia",
    "yellow eyes|yellow skin|yellowish|jaundice": "jaundice",
    "swollen feet|swollen legs|swelling|puffy": "oedema swelling",
    "wasting|too thin|very thin|not gaining weight|malnourish|underweight": "malnutrition",
    "pregnant|pregnancy|expecting|antenatal|carrying a baby": "pregnancy antenatal maternal",
    "labour|in labor|contractions|delivery": "labour delivery",
    "bleeding after birth|heavy bleeding after delivery": "postpartum haemorrhage bleeding",
    "high blood pressure|blood pressure|hypertension|bp": "hypertension blood pressure",
    "sugar disease|high sugar|diabetes|diabetic": "diabetes",
    "passing urine often|burning urine|pain when urinating|painful urination|urine": "urinary urine infection",
    "snake|snakebite|bitten by snake": "snake bite bites",
    "dog bite|animal bite|bitten": "bite bites rabies",
    "burn|burns|scald|scalded|hot water": "burns scalds",
    "cut|wound|injury|injured|bleeding wound": "wound wounds injury",
    "broken bone|fracture|sprain": "fractures sprain fracture",
    "swallowed|poison|poisoning|overdose": "poisoning poison ingestion",
    "head injury|hit his head|fell on head": "head injury trauma",
    "ear pain|earache|discharge from ear": "ear pain discharge",
    "eye pain|red eye|sore eye|pus in eye": "eye conjunctivitis",
    "toothache|tooth pain|gum": "oral dental tooth",
    "rash|itching|itchy|skin sore": "skin rash itching",
    "cough|coughing|cough for weeks|chronic cough": "cough persistent cough tuberculosis",
    "malaria|chills|shivering": "malaria fever",
    "hiv|aids|positive status": "hiv aids",
    "std|sti|discharge from private|genital": "sexually transmitted infection sti",
    "baby not breastfeeding|not suckling|cannot suckle|refuses breast": "unable to suckle breastfeeding feeding",
    "cord|navel|umbilical": "umbilical cord",
    "headache|head pain|head dey": "headache",
    "weak|tired|no strength|fatigue|dizzy|faint": "weakness fatigue dizziness",
    "old man|old woman|elderly|aged|grandmother|grandfather": "elderly geriatric",
    "teenager|adolescent|puberty|teen": "adolescent puberty",
    "family planning|contraception|birth control|child spacing": "family planning contraception",
    "worms|worm": "worm helminth infestation",
    "measles|rash and fever": "measles rash fever",
    "mental|depressed|depression|anxious|anxiety|suicide|harm himself|harm herself|kill himself|kill herself": "mental health depression",
    "first period|periods|period|menstruation|menstrual|menarche|monthly flow": "puberty menstruation menstrual",
    "after giving birth|after childbirth|after delivery|postpartum|post-partum|just delivered|mother bleeding": "postnatal postpartum delivery",
    "raped|rape|sexually assaulted|sexual assault|molested|defiled": "sexual assault rape",
    "drugs|drug use|using drugs|alcohol|drinking too much|drunk|smoking|substance": "drug substance abuse alcoholism",
    "private part|private parts|genitals|penis|vagina|sores in the|discharge from": "sexually transmitted infection genito-urinary genital",
    "stiff neck|neck stiffness|neck pain": "neck stiff meningitis headache",
    "hot flushes|hot flashes|stopped menstruating|menopause": "pre-menopause menopause",
    "joint pain|knee pain|arthritis|back pain|difficulty walking": "musculo skeletal joint pain",
    "forget|forgetful|forgetfulness|confused|confusion|dementia": "confusion memory mental disorders elderly",
    "difficulty passing urine|cannot pass urine|weak urine stream|prostate": "urinary genito-urinary retention",
    "worried about contraception|pills|injectable|implant|condom": "family planning contraception contraceptive",
    "dehydrated|dehydration|thirsty|sunken eyes": "dehydration diarrhoea",
    "unconscious|not responding|passed out|collapsed": "emergency unconscious alertness",
    "yellow baby|baby yellow": "jaundice newborn",
}
_COMPILED = [(re.compile(r"\b(?:" + "|".join(re.escape(p).replace(r"\ ", r"\s+") for p in k.split("|")) + r")", re.I), v) for k, v in _RAW.items()]


def expand(query: str) -> str:
    """Original query + canonical terms for every matching lay phrase."""
    extra = [v for rx, v in _COMPILED if rx.search(query)]
    return query + (" " + " ".join(extra) if extra else "")
