// Generates JSON Schema for every public contract into ../schemas (docs/06). `--check` fails on drift (CI).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod/v4";
import {
  ASRResponse, ClinicalSupportResponseV1, ErrorEnvelope, TriageRecommendationResponseV1, TriageTurnResponse,
} from "../src/index.js";

const targets: Record<string, z.ZodType> = {
  "triage-recommendation-response.v1": TriageRecommendationResponseV1,
  "triage-turn-response": TriageTurnResponse,
  "clinical-support-response.v1": ClinicalSupportResponseV1,
  "asr-response": ASRResponse,
  "error-envelope": ErrorEnvelope,
};
const dir = fileURLToPath(new URL("../schemas/", import.meta.url));
const check = process.argv.includes("--check");
mkdirSync(dir, { recursive: true });
let drift = 0;
for (const [name, schema] of Object.entries(targets)) {
  const out = JSON.stringify(z.toJSONSchema(schema), null, 2) + "\n";
  const path = `${dir}${name}.schema.json`;
  if (check) {
    if (!existsSync(path) || readFileSync(path, "utf8") !== out) { console.error(`DRIFT: ${name}`); drift++; }
  } else writeFileSync(path, out);
}
if (check && drift) process.exit(1);
console.log(check ? "schemas up to date" : `wrote ${Object.keys(targets).length} schemas`);
