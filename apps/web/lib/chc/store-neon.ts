/* Postgres (Neon) store for the game server, over Neon's serverless HTTP driver: no connection pool to manage in Vercel
   functions. Tables chc_entitlements and chc_case_stats, and the shared rate_counters, come from packages/database migrations. */
import { neon } from '@neondatabase/serverless';
import type { Store } from './server';

export function neonStore(url: string): Store {
  const sql = neon(url);
  return {
    async owned(playerId) {
      const rows = await sql`SELECT DISTINCT "productId" FROM chc_entitlements WHERE "playerId" = ${playerId}`;
      return rows.map((r) => r.productId as string);
    },
    async grant(g) {
      await sql`INSERT INTO chc_entitlements ("purchaseId", "playerId", "productId", mode) VALUES (${g.purchaseId}, ${g.playerId}, ${g.productId}, ${g.mode})
                ON CONFLICT ("purchaseId") DO NOTHING`;
    },
    async record(events) {
      for (const e of events) {
        const plays = e.correct === undefined ? 0 : 1, correct = e.correct ? 1 : 0, ok = e.sounds === 'ok' ? 1 : 0, off = e.sounds === 'off' ? 1 : 0;
        await sql`INSERT INTO chc_case_stats ("caseId", lang, desk, plays, correct, "soundsOk", "soundsOff")
                  VALUES (${e.caseId}, ${e.lang}, ${e.desk}, ${plays}, ${correct}, ${ok}, ${off})
                  ON CONFLICT ("caseId", lang, desk) DO UPDATE SET
                    plays = chc_case_stats.plays + EXCLUDED.plays, correct = chc_case_stats.correct + EXCLUDED.correct,
                    "soundsOk" = chc_case_stats."soundsOk" + EXCLUDED."soundsOk", "soundsOff" = chc_case_stats."soundsOff" + EXCLUDED."soundsOff"`;
      }
    },
    async stats() {
      const rows = await sql`SELECT "caseId", lang, desk, plays, correct, "soundsOk", "soundsOff" FROM chc_case_stats ORDER BY "caseId", lang`;
      return rows.map((r) => ({ caseId: r.caseId, lang: r.lang, desk: r.desk, plays: r.plays, correct: r.correct, soundsOk: r.soundsOk, soundsOff: r.soundsOff }));
    },
    async hit(key, windowMs) {
      const secs = windowMs / 1000;
      const rows = await sql`
        INSERT INTO rate_counters ("key", "windowStart", "count") VALUES (${key}, now(), 1)
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN rate_counters."windowStart" < now() - make_interval(secs => ${secs}) THEN 1 ELSE rate_counters."count" + 1 END,
          "windowStart" = CASE WHEN rate_counters."windowStart" < now() - make_interval(secs => ${secs}) THEN now() ELSE rate_counters."windowStart" END
        RETURNING "count"`;
      return Number(rows[0]?.count ?? 1);
    },
  };
}
