import type { UnscopedDb } from "./prisma";

/** Fixed-window counters in Postgres, shared by every API instance (cost and abuse controls must hold when the service scales out).
 *  `hit` atomically increments the window's count — resetting it when the window has expired — and returns the new count.
 *  Counters are not tenant data, hence the unscoped client (allow-listed in test/tenancy.test.ts). */
export interface Quota {
  hit(key: string, windowMs: number, by?: number): Promise<number>;
  peek(key: string, windowMs: number): Promise<number>;
}

export function makeQuota(unscopedDb: UnscopedDb): Quota {
  return {
    async hit(key, windowMs, by = 1) {
      const n = Math.max(0, Math.round(by));
      const rows = await unscopedDb.$queryRaw<{ count: number }[]>`
        INSERT INTO "rate_counters" ("key", "windowStart", "count") VALUES (${key}, now(), ${n})
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE WHEN "rate_counters"."windowStart" < now() - make_interval(secs => ${windowMs / 1000}) THEN ${n} ELSE "rate_counters"."count" + ${n} END,
          "windowStart" = CASE WHEN "rate_counters"."windowStart" < now() - make_interval(secs => ${windowMs / 1000}) THEN now() ELSE "rate_counters"."windowStart" END
        RETURNING "count"`;
      return Number(rows[0]?.count ?? n);
    },
    async peek(key, windowMs) {
      const r = await unscopedDb.rateCounter.findUnique({ where: { key } });
      if (!r || r.windowStart.getTime() < Date.now() - windowMs) return 0;
      return r.count;
    },
  };
}

/** Calendar-day window key (UTC), so a daily cap resets at midnight UTC rather than 24 h after the first hit. */
export const dayKey = (prefix: string, now = new Date()) => `${prefix}:${now.toISOString().slice(0, 10)}`;
