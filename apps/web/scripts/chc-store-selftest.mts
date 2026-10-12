/* Self-test of the game store against a real Neon database: writes clearly named test rows, reads them back, deletes them.
   DATABASE_URL=… npx tsx apps/web/scripts/chc-store-selftest.mts   (prints counts only, never the url) */
import { neon } from "@neondatabase/serverless";
import { neonStore } from "../lib/chc/store-neon.ts";
const url = process.env.DATABASE_URL!; const s = neonStore(url); const sql = neon(url);
await s.record([{ caseId: "zz-selftest", lang: "ha", desk: "shift", correct: true }, { caseId: "zz-selftest", lang: "ha", desk: "shift", sounds: "ok" }]);
const row = (await s.stats()).find((r) => r.caseId === "zz-selftest");
await s.grant({ purchaseId: "zz-selftest-pur", playerId: "t_zzselftest", productId: "health_officer_course", mode: "test" });
await s.grant({ purchaseId: "zz-selftest-pur", playerId: "t_zzselftest", productId: "health_officer_course", mode: "test" });
const owned = await s.owned("t_zzselftest");
const n1 = await s.hit("chc:selftest", 60000), n2 = await s.hit("chc:selftest", 60000);
await sql`DELETE FROM chc_case_stats WHERE "caseId" = 'zz-selftest'`; await sql`DELETE FROM chc_entitlements WHERE "purchaseId" = 'zz-selftest-pur'`; await sql`DELETE FROM rate_counters WHERE key = 'chc:selftest'`;
console.log(JSON.stringify({ row: row && { plays: row.plays, correct: row.correct, soundsOk: row.soundsOk }, owned, counter: [n1, n2] }));
