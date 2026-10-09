import type { RedFlagSeverity, TrafficLight, UrgencyLevel, UrgencySource } from "./enums.js";

/** Ordered lowest -> highest. Index = rank. */
export const URGENCY_ORDER: readonly UrgencyLevel[] = ["ROUTINE", "MONITOR", "REFER", "URGENT", "EMERGENCY"];

export const urgencyRank = (u: UrgencyLevel): number => URGENCY_ORDER.indexOf(u);

export const maxUrgency = (a: UrgencyLevel, b: UrgencyLevel): UrgencyLevel =>
  urgencyRank(a) >= urgencyRank(b) ? a : b;

export const trafficLightFor = (u: UrgencyLevel): TrafficLight =>
  u === "ROUTINE" || u === "MONITOR" ? "GREEN" : u === "REFER" ? "AMBER" : "RED";

/** Lexicon severity -> minimum urgency (docs/07 §7.4). WATCH never allows ROUTINE/MONITOR. */
export const floorForSeverity = (s: RedFlagSeverity): UrgencyLevel =>
  s === "EMERGENCY" ? "EMERGENCY" : s === "URGENT" ? "URGENT" : "REFER";

/**
 * Final urgency = max(LLM, rule floor). The LLM can raise but never lower (FR-TRI-03).
 * `source` records who decided.
 */
export function applyUrgencyFloor(
  llm: UrgencyLevel,
  floor: UrgencyLevel | null,
): { urgency: UrgencyLevel; source: UrgencySource } {
  if (floor === null) return { urgency: llm, source: "LLM" };
  const r = urgencyRank(floor), l = urgencyRank(llm);
  if (r > l) return { urgency: floor, source: "RULE" };
  if (r === l) return { urgency: llm, source: "BOTH" };
  return { urgency: llm, source: "LLM" };
}

/** Baseline free-text urgency strings (docs/05 §2.1) -> enum; null when unknown. */
export function legacyUrgencyToLevel(label: string | null | undefined): UrgencyLevel | null {
  if (!label) return null;
  const s = label.toLowerCase();
  if (s.includes("emergency")) return "EMERGENCY";
  if (s.includes("urgent")) return "URGENT";
  if (s.includes("refer")) return "REFER";
  if (s.includes("monitor")) return "MONITOR";
  if (s.includes("routine")) return "ROUTINE";
  return null;
}
