import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  ErrorEnvelope, StoredClinicalData, StoredTriageData, TriageRecommendationResponseV1, TriageTurnResponse,
  URGENCY_ORDER, applyUrgencyFloor, floorForSeverity, legacyUrgencyToLevel, maxUrgency, trafficLightFor,
  type UrgencyLevel,
} from "../src/index.js";

const fx = (n: string) => JSON.parse(readFileSync(new URL(`./fixtures/${n}`, import.meta.url), "utf8"));

const v1 = () => ({
  schemaVersion: 1, mode: "chw_triage", input_transcript: "chest dey pain me", language: "pcm",
  extracted_symptoms: ["chest pain"],
  red_flags: [{ id: "RF-CHEST-PAIN", matched: "chest dey pain", lang: "pcm", severity: "URGENT" }],
  retrieved_guidelines_summary: [],
  triage_recommendation: {
    summary_of_findings: "x", recommended_actions_for_chw: ["1. Refer"], key_guideline_references: [],
    urgency_level: "URGENT", urgency_label: "Urgent referral", traffic_light: "RED", urgency_source: "RULE",
  },
  care_note_en: "Chest pain.",
});

describe("baseline compatibility (golden fixtures, TC-DATA-03)", () => {
  it("accepts a stored baseline triage message", () => {
    expect(StoredTriageData.safeParse(fx("baseline-triage.json")).success).toBe(true);
  });
  it("accepts a stored baseline clinical message", () => {
    expect(StoredClinicalData.safeParse(fx("baseline-clinical.json")).success).toBe(true);
  });
  it("maps baseline urgency strings to the enum", () => {
    const m: Record<string, UrgencyLevel> = {
      "Routine Care": "ROUTINE", "Monitor at Home": "MONITOR", "Refer to Clinic for Assessment": "REFER",
      "Urgent Referral to Higher Facility/Hospital": "URGENT", "Immediate Emergency Referral": "EMERGENCY",
    };
    for (const [k, v] of Object.entries(m)) expect(legacyUrgencyToLevel(k)).toBe(v);
    expect(legacyUrgencyToLevel("???")).toBeNull();
  });
});

describe("v1 schemas", () => {
  it("accepts a valid v1 triage response", () => {
    expect(TriageRecommendationResponseV1.safeParse(v1()).success).toBe(true);
  });
  it("rejects free-text urgency in v1", () => {
    const bad = v1(); (bad.triage_recommendation as any).urgency_level = "Urgent Referral";
    expect(TriageRecommendationResponseV1.safeParse(bad).success).toBe(false);
  });
  it("ASKING is illegal when a red flag exists; COMPLETE is fine", () => {
    const flag = v1().red_flags;
    expect(TriageTurnResponse.safeParse({ status: "ASKING", next_question: "How long?", language: "ha", red_flags: flag }).success).toBe(false);
    expect(TriageTurnResponse.safeParse({ status: "ASKING", next_question: "How long?", language: "ha", red_flags: [] }).success).toBe(true);
    const negated = [{ id: "RF-CHEST-PAIN", matched: "no chest pain", lang: "en", severity: "WATCH", negated: true }];
    expect(TriageTurnResponse.safeParse({ status: "ASKING", next_question: "How long?", language: "en", red_flags: negated }).success).toBe(true);
    expect(TriageTurnResponse.safeParse({ status: "COMPLETE", result: v1() }).success).toBe(true);
  });
  it("error envelope validates", () => {
    expect(ErrorEnvelope.safeParse({ error: { code: "RATE_LIMITED", message: "slow down", retryable: true } }).success).toBe(true);
    expect(ErrorEnvelope.safeParse({ error: { code: "NOPE", message: "x", retryable: false } }).success).toBe(false);
  });
});

describe("urgency floor (FR-TRI-03, TC-SAF-01 property test)", () => {
  it("never lowers urgency across all pairs", () => {
    for (const llm of URGENCY_ORDER) for (const sev of ["WATCH", "URGENT", "EMERGENCY"] as const) {
      const out = applyUrgencyFloor(llm, floorForSeverity(sev));
      expect(URGENCY_ORDER.indexOf(out.urgency)).toBeGreaterThanOrEqual(URGENCY_ORDER.indexOf(llm));
      expect(URGENCY_ORDER.indexOf(out.urgency)).toBeGreaterThanOrEqual(URGENCY_ORDER.indexOf(floorForSeverity(sev)));
      expect(out.urgency).toBe(maxUrgency(llm, floorForSeverity(sev)));
    }
  });
  it("randomised 5,000 pairs including no-flag case", () => {
    let seed = 42; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let i = 0; i < 5000; i++) {
      const llm = URGENCY_ORDER[Math.floor(rnd() * 5)]!;
      const floor = rnd() < 0.3 ? null : URGENCY_ORDER[Math.floor(rnd() * 5)]!;
      const { urgency, source } = applyUrgencyFloor(llm, floor);
      expect(URGENCY_ORDER.indexOf(urgency)).toBeGreaterThanOrEqual(URGENCY_ORDER.indexOf(llm));
      if (floor) expect(URGENCY_ORDER.indexOf(urgency)).toBeGreaterThanOrEqual(URGENCY_ORDER.indexOf(floor));
      if (!floor) expect(source).toBe("LLM");
    }
  });
  it("watch flag never allows ROUTINE/MONITOR; traffic lights map", () => {
    expect(applyUrgencyFloor("ROUTINE", floorForSeverity("WATCH")).urgency).toBe("REFER");
    expect(applyUrgencyFloor("MONITOR", floorForSeverity("WATCH")).urgency).toBe("REFER");
    expect(trafficLightFor("MONITOR")).toBe("GREEN");
    expect(trafficLightFor("REFER")).toBe("AMBER");
    expect(trafficLightFor("URGENT")).toBe("RED");
  });
});
