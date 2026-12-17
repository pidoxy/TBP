#!/usr/bin/env node
// Page-weight budget (NFR-05, TC-PERF-02): the JavaScript a phone downloads to open a page, gzipped, from `.next/build-manifest.json`.
// Counts the page's own chunks plus the shared _app chunks, each file once. Run after `next build`:  node scripts/check-bundle.mjs
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const BUDGET_KB = 300;
// Reference and side pages that are not part of the Core product budget: the Paper design board, the CodeSwitch demo and the game.
const EXEMPT = new Set(["/design/paper", "/codeswitch", "/chc", "/_app", "/_error", "/404", "/500"]);

const dir = join(process.cwd(), ".next");
const manifest = JSON.parse(readFileSync(join(dir, "build-manifest.json"), "utf8"));
const size = new Map();
const gz = (f) => { if (!size.has(f)) size.set(f, gzipSync(readFileSync(join(dir, f)), { level: 9 }).length); return size.get(f); };
const app = manifest.pages["/_app"] ?? [];

const rows = Object.entries(manifest.pages).map(([page, files]) => {
  const js = [...new Set([...app, ...files, ...(manifest.rootMainFiles ?? []), ...(manifest.polyfillFiles ?? [])])].filter((f) => f.endsWith(".js"));
  return { page, kb: js.reduce((n, f) => n + gz(f), 0) / 1024, exempt: EXEMPT.has(page) };
}).sort((a, b) => b.kb - a.kb);

let over = 0;
for (const r of rows) {
  const flag = r.exempt ? "  (not budgeted)" : r.kb > BUDGET_KB ? "  OVER BUDGET" : "";
  if (!r.exempt && r.kb > BUDGET_KB) over++;
  console.log(`${r.kb.toFixed(1).padStart(7)} KB  ${r.page}${flag}`);
}
console.log(`\nBudget: ${BUDGET_KB} KB gzipped JavaScript per page. ${over ? `${over} page(s) over.` : "All budgeted pages are within it."}`);
process.exit(over ? 1 : 0);
