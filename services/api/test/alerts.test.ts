import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { makeMetrics } from "../src/lib/metrics";

/** deploy/monitoring may only use metrics the API really exports, or an alert silently never fires and a panel stays empty (NFR-09). */
const MON = join(__dirname, "../../../deploy/monitoring");
const usedIn = (text: string) => [...new Set([...text.matchAll(/\baidcare_[a-z_]+/g)].map((m) => m[0].replace(/_(bucket|count|sum)$/, "")))];
const exported = () => {
  const m = makeMetrics();
  m.httpRequest("GET", "/patients", 200, 10); m.engineCall("triageTurn", "ok", 10); m.jobFinished("document.ocr", "done", 10); m.safetyFloorApplied("api");
  m.aiUsage("chw_triage", { inputTokens: 1, outputTokens: 1, costUsd: 0.001 }); m.triageCompleted("chw_triage");
  return new Set([...m.render().matchAll(/^# TYPE (\S+)/gm)].map((x) => x[1]));
};
describe("monitoring", () => {
  it.each(["alerts.yml", "grafana/dashboards/aidcare.json"])("every aidcare_* metric in %s is exported by GET /metrics", (file) => {
    const used = usedIn(readFileSync(join(MON, file), "utf8"));
    expect(used.length).toBeGreaterThan(3);
    const have = exported();
    for (const name of used) expect(have, name).toContain(name);
  });
});
