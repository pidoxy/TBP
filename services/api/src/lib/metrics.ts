/**
 * Minimal Prometheus metrics (NFR-09, architecture rule A10 "observable by default"). No client library is needed for counters
 * and fixed-bucket histograms. Labels are low-cardinality only: route templates (never raw URLs with ids), status classes,
 * engine operations, job names. Nothing about patients or users is ever a label.
 */
const BUCKETS_MS = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000];

type Labels = Record<string, string>;
const key = (l: Labels) => Object.keys(l).sort().map((k) => `${k}="${String(l[k]).replace(/["\\\n]/g, "_")}"`).join(",");

class Counter {
  private v = new Map<string, number>();
  constructor(readonly name: string, readonly help: string) {}
  inc(l: Labels, by = 1) { const k = key(l); this.v.set(k, (this.v.get(k) ?? 0) + by); }
  render() { return [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} counter`, ...[...this.v].map(([k, n]) => `${this.name}{${k}} ${n}`)]; }
}

class Histogram {
  private v = new Map<string, { buckets: number[]; sum: number; count: number }>();
  constructor(readonly name: string, readonly help: string) {}
  observe(l: Labels, ms: number) {
    const k = key(l);
    const h = this.v.get(k) ?? { buckets: BUCKETS_MS.map(() => 0), sum: 0, count: 0 };
    BUCKETS_MS.forEach((b, i) => { if (ms <= b) h.buckets[i]! += 1; });
    h.sum += ms; h.count += 1; this.v.set(k, h);
  }
  render() {
    const out = [`# HELP ${this.name} ${this.help}`, `# TYPE ${this.name} histogram`];
    for (const [k, h] of this.v) {
      const sep = k ? "," : "";
      BUCKETS_MS.forEach((b, i) => out.push(`${this.name}_bucket{${k}${sep}le="${b}"} ${h.buckets[i]}`));
      out.push(`${this.name}_bucket{${k}${sep}le="+Inf"} ${h.count}`, `${this.name}_sum{${k}} ${h.sum}`, `${this.name}_count{${k}} ${h.count}`);
    }
    return out;
  }
}

export type AiKind = "chw_triage" | "clinical" | "public_triage";

export interface Metrics {
  httpRequest(method: string, route: string, status: number, ms: number): void;
  engineCall(op: string, outcome: "ok" | "error", ms: number): void;
  jobFinished(name: string, outcome: "done" | "retry" | "failed", ms: number): void;
  safetyFloorApplied(source: "engine" | "api"): void;
  /** Model cost of one engine turn (NFR-14). kind: chw_triage | clinical | public_triage. */
  aiUsage(kind: AiKind, u: { inputTokens: number; outputTokens: number; costUsd: number }): void;
  /** A triage reached a result (the denominator for cost per triage). */
  triageCompleted(kind: "chw_triage" | "public_triage"): void;
  render(): string;
}

export function makeMetrics(): Metrics {
  const http = new Histogram("aidcare_http_request_duration_ms", "API request latency by route template and status class");
  const engine = new Histogram("aidcare_engine_call_duration_ms", "Engine call latency by operation and outcome");
  const jobs = new Histogram("aidcare_job_duration_ms", "Background job attempt duration by job and outcome");
  const floors = new Counter("aidcare_safety_floor_applied_total", "Times a deterministic safety floor raised the urgency");
  const cost = new Counter("aidcare_ai_cost_usd_total", "Model cost of engine turns in USD, priced by the engine (LLM_PRICES)");
  const tokens = new Counter("aidcare_ai_tokens_total", "Model tokens used by engine turns, by direction");
  const completed = new Counter("aidcare_triage_completed_total", "Triages that reached a result");
  const started = Date.now();
  return {
    httpRequest: (method, route, status, ms) => http.observe({ method, route, status: `${Math.floor(status / 100)}xx` }, ms),
    engineCall: (op, outcome, ms) => engine.observe({ op, outcome }, ms),
    jobFinished: (name, outcome, ms) => jobs.observe({ job: name, outcome }, ms),
    safetyFloorApplied: (source) => floors.inc({ source }),
    aiUsage: (kind, u) => { cost.inc({ kind }, u.costUsd); tokens.inc({ kind, direction: "input" }, u.inputTokens); tokens.inc({ kind, direction: "output" }, u.outputTokens); },
    triageCompleted: (kind) => completed.inc({ kind }),
    render: () => [
      "# HELP aidcare_process_uptime_seconds Seconds since this API instance started", "# TYPE aidcare_process_uptime_seconds gauge",
      `aidcare_process_uptime_seconds ${Math.round((Date.now() - started) / 1000)}`,
      ...http.render(), ...engine.render(), ...jobs.render(), ...floors.render(), ...cost.render(), ...tokens.render(), ...completed.render(), "",
    ].join("\n"),
  };
}
