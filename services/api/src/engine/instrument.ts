import type { Metrics } from "../lib/metrics";
import type { EngineClient } from "./client";

const OPS = new Set(["triageTurn", "clinicalTurn", "asr", "tts", "safetyCheck", "ocr", "translate"]);

/** Wraps any EngineClient so every engine call records latency and outcome. A Proxy keeps every other property
 *  (and test fakes' switches) untouched. */
export function instrumentEngine<T extends EngineClient>(engine: T, metrics: Metrics): T {
  return new Proxy(engine, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || !OPS.has(prop) || typeof v !== "function") return v;
      return async (...args: unknown[]) => {
        const t = Date.now();
        try { const out = await (v as (...a: unknown[]) => Promise<unknown>).apply(target, args); metrics.engineCall(prop, "ok", Date.now() - t); return out; }
        catch (e) { metrics.engineCall(prop, "error", Date.now() - t); throw e; }
      };
    },
  });
}
